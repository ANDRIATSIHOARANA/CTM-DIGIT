import secrets

from django.db import models


def nouvelle_reference():
    return "D" + secrets.token_hex(4).upper()


class Demande(models.Model):
    """Une demande de mesure envoyée par un client."""
    ref = models.CharField("référence", max_length=20, unique=True, default=nouvelle_reference)
    cree = models.DateTimeField("reçue le", auto_now_add=True)
    statut = models.CharField(max_length=20, default="nouvelle")
    nom = models.CharField(max_length=120)
    telephone = models.CharField("téléphone", max_length=40, blank=True)
    taille = models.FloatField("taille (cm)")
    poids = models.FloatField("poids (kg)", null=True, blank=True)
    # Le reste (estimations, corrections, consentement, alertes...) en JSON
    donnees = models.JSONField(default=dict)
    finales = models.JSONField("mesures retenues par le tailleur", default=dict, blank=True)
    note = models.TextField(blank=True)
    valide_le = models.DateTimeField(null=True, blank=True)
    # Petites images de contrôle, seulement si le client a coché la case
    photo_face = models.TextField(blank=True)
    photo_profil = models.TextField(blank=True)
    photos_expire = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-cree"]

    def __str__(self):
        return f"{self.nom} ({self.ref})"


class Reglage(models.Model):
    cle = models.CharField(max_length=50, primary_key=True)
    valeur = models.JSONField(default=dict)

    def __str__(self):
        return self.cle
