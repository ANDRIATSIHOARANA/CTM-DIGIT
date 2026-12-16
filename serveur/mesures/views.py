"""API JSON utilisée par l'application (frontend/stockage.js, mode « serveur »)."""
import json
import math
from datetime import timedelta

from django.conf import settings
from django.contrib.auth import authenticate, login, logout
from django.http import HttpResponse, JsonResponse
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_http_methods

from .models import Demande, Reglage

CLES_MESURES = ["carrure", "longueur_manche", "longueur_veste", "tour_poitrine",
                "tour_taille_pantalon", "tour_hanches", "tour_ventre", "tour_biceps", "tour_genou",
                "ouverture_jambe", "tour_cuisse", "longueur_pantalon"]
CHAMPS_LIBRES = ["sexe", "coupe", "vetement", "consentement", "estimations", "corrigees", "manuelles",
                 "confiance", "alertes", "version_algo", "calibration_n"]


def _json(request):
    try:
        return json.loads(request.body or b"{}")
    except ValueError:
        return None


def _tailleur(request):
    return request.user.is_authenticated and request.user.is_staff


def _refus():
    return JsonResponse({"erreur": "connexion nécessaire"}, status=401)


def _nombre(v, mini, maxi):
    try:
        v = float(v)
    except (TypeError, ValueError):
        return None
    return v if math.isfinite(v) and mini <= v <= maxi else None


def _mesures_propres(d):
    if not isinstance(d, dict):
        return {}
    return {k: v for k, v in ((k, _nombre(d.get(k), 0, 400)) for k in CLES_MESURES) if v is not None}


def purger_photos():
    """Efface les photos dont la date limite est passée."""
    return Demande.objects.filter(photos_expire__lt=timezone.now()).exclude(photo_face="", photo_profil="").update(
        photo_face="", photo_profil="", photos_expire=None)


def _vers_dict(d, avec_photos=True):
    out = {**d.donnees, "id": d.ref, "cree": d.cree.isoformat(), "statut": d.statut, "nom": d.nom,
           "telephone": d.telephone, "taille": d.taille, "poids": d.poids, "finales": d.finales,
           "note": d.note, "valide_le": d.valide_le.isoformat() if d.valide_le else None, "photos": None}
    if avec_photos and d.photo_face:
        out["photos"] = {"face": d.photo_face, "profil": d.photo_profil,
                         "expire": d.photos_expire.isoformat() if d.photos_expire else None}
    return out


@ensure_csrf_cookie
def etat(request):
    return JsonResponse({"ok": True, "tailleur": _tailleur(request)})


@require_http_methods(["POST"])
def connexion(request):
    d = _json(request) or {}
    u = authenticate(request, username=d.get("utilisateur", ""), password=d.get("mot_de_passe", ""))
    if u is None or not u.is_staff:
        return JsonResponse({"erreur": "identifiants incorrects"}, status=403)
    login(request, u)
    return JsonResponse({"ok": True})


@require_http_methods(["POST"])
def deconnexion(request):
    logout(request)
    return JsonResponse({"ok": True})


def _image_ok(s):
    return isinstance(s, str) and s.startswith("data:image/jpeg;base64,") and len(s) < 400_000


@require_http_methods(["GET", "POST"])
def demandes(request):
    if request.method == "GET":
        if not _tailleur(request):
            return _refus()
        purger_photos()
        return JsonResponse([_vers_dict(d, avec_photos=False) for d in Demande.objects.all()[:500]], safe=False)

    d = _json(request)
    if not isinstance(d, dict):
        return JsonResponse({"erreur": "données illisibles"}, status=400)
    if not (isinstance(d.get("consentement"), dict) and d["consentement"].get("mesures") is True):
        return JsonResponse({"erreur": "consentement manquant"}, status=400)
    taille = _nombre(d.get("taille"), 100, 250)
    nom = str(d.get("nom", "")).strip()[:120]
    if not nom or taille is None:
        return JsonResponse({"erreur": "nom ou taille manquant"}, status=400)
    donnees = {k: d.get(k) for k in CHAMPS_LIBRES if k in d}
    for k in ("estimations", "corrigees", "manuelles"):
        donnees[k] = _mesures_propres(d.get(k))
    obj = Demande(nom=nom, telephone=str(d.get("telephone", ""))[:40], taille=taille,
                  poids=_nombre(d.get("poids"), 20, 300), donnees=donnees)
    p = d.get("photos")
    if d["consentement"].get("photos") is True and isinstance(p, dict) and _image_ok(p.get("face")) and _image_ok(p.get("profil")):
        obj.photo_face, obj.photo_profil = p["face"], p["profil"]
        obj.photos_expire = timezone.now() + timedelta(days=settings.JOURS_PHOTOS)
    obj.save()
    return JsonResponse({"id": obj.ref}, status=201)


@require_http_methods(["GET", "PATCH", "DELETE"])
def demande(request, ref):
    if not _tailleur(request):
        return _refus()
    try:
        obj = Demande.objects.get(ref=ref)
    except Demande.DoesNotExist:
        return JsonResponse({"erreur": "introuvable"}, status=404)
    if request.method == "GET":
        return JsonResponse(_vers_dict(obj))
    if request.method == "DELETE":
        obj.delete()
        return HttpResponse(status=204)
    d = _json(request) or {}
    if "finales" in d:
        obj.finales = _mesures_propres(d["finales"])
    if "note" in d:
        obj.note = str(d["note"])[:2000]
    if d.get("statut") in ("nouvelle", "validée"):
        obj.statut = d["statut"]
    if "valide_le" in d:
        obj.valide_le = parse_datetime(str(d["valide_le"])) if d["valide_le"] else None
    if "photos" in d and d["photos"] is None:
        obj.photo_face = obj.photo_profil = ""
        obj.photos_expire = None
    obj.save()
    return JsonResponse({"id": obj.ref})


@require_http_methods(["GET", "PUT"])
def calibration(request):
    if request.method == "GET":
        r = Reglage.objects.filter(cle="calibration").first()
        return JsonResponse(r.valeur if r else None, safe=False)
    if not _tailleur(request):
        return _refus()
    d = _json(request)
    if not isinstance(d, dict):
        return JsonResponse({"erreur": "données illisibles"}, status=400)
    Reglage.objects.update_or_create(cle="calibration", defaults={"valeur": d})
    return JsonResponse(d)
