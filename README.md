# Application de prise de mesure à distance (V1)

Un client se fait mesurer avec **2 photos (face + profil), sa taille et son poids**.
L'application estime **12 mesures** (fiche finale V1, hommes adultes, veste et pantalon) et le
**tailleur relit, corrige et valide** dans son espace.

## Ce qu'il y a dans ce dossier

| Dossier / fichier | Rôle |
|---|---|
| `frontend/` | L'application elle-même (ce que voient le client et le tailleur sur le téléphone). HTML + JavaScript, sans outil de compilation. |
| `frontend/mesure.js` | Le calcul des mesures (même méthode que le script `faisabilite/faisabilite.py`, vérifiée : mêmes résultats au millimètre sur la silhouette de test). |
| `frontend/vendor/` et `frontend/modeles/` | MediaPipe (Google, licence Apache 2.0) : l'outil qui trouve le corps sur la photo. Environ 24 Mo, téléchargés une seule fois par téléphone. |
| `serveur/` | Le petit serveur (Django, Python) qui reçoit les demandes des clients et les garde dans une base de données. |
| `render.yaml` | Réglages pour héberger le tout sur Render en quelques clics (option B ci-dessous). |

## Comment ça marche

1. **Consentement** (loi 2014-038) : case obligatoire pour envoyer les mesures, case facultative pour envoyer une petite copie des photos (gardée 90 jours au maximum, puis effacée automatiquement).
2. **Infos** : nom, téléphone, taille (pieds nus), poids, vêtement, coupe préférée.
3. **Préparation** : consignes illustrées.
4. **Photo de face**, puis 5. **photo de profil** : avec l'appareil photo du téléphone, la galerie, ou la caméra avec minuteur de 10 s et indicateur « téléphone bien droit ». Chaque photo est vérifiée tout de suite (personne coupée, mauvaise orientation…).
6. **Résultat** : les 9 mesures avec une confiance (élevée / moyenne / faible). Le client peut ajouter ses propres tours s'il a un mètre ruban, puis envoie au tailleur.

**Les photos ne quittent jamais le téléphone pour le calcul** : tout est calculé dans le téléphone.
Le serveur ne reçoit que les chiffres (et la petite copie des photos si le client l'a accepté).

**Espace tailleur** (`#tailleur`) : liste des demandes, photos de contrôle (silhouette en vert,
points du corps en rouge, niveaux en bleu), tableau « estimation photo / mesure du client /
mesure retenue », bouton Valider, suppression (droit à l'effacement), export tableur.

**L'outil apprend des corrections du tailleur** : bouton « Recalculer la correction ».
- À partir de 5 clients validés : il enlève l'écart moyen entre ses estimations et les mesures du tailleur.
- À partir de 15 : il utilise aussi la taille et le poids (petite régression).

Avant ça, les estimations sont **brutes** : le test sur BodyM a montré qu'elles peuvent être
loin (tour de poitrine surtout). C'est pourquoi le tailleur doit mesurer lui-même ses premiers
clients et taper ses valeurs : c'est ce qui rend l'outil précis.

## Option A : essayer tout de suite (rien à installer)

La page de démonstration publiée sur claude.ai fait tout fonctionner, données comprises.
Limite : seules les personnes à qui vous partagez la page (avec un compte Claude) peuvent l'ouvrir.
C'est pour tester, pas pour les vrais clients.

## Option B : mettre en ligne pour de vrai (recommandé), sur Render

Coût estimé : environ 7 $/mois pour le serveur + 6 $/mois pour la base de données
(**à vérifier** sur render.com/pricing, les prix changent).

1. Créez un dépôt sur GitHub et envoyez-y **tout le contenu de ce dossier** (`frontend/`,
   `serveur/`, `render.yaml`, `README.md`, `.gitignore`). Sur le site GitHub : « Add file »
   → « Upload files », glissez les dossiers. Les plus gros fichiers font 15 Mo : ça passe.
2. Créez un compte sur https://render.com, puis « New » → « Blueprint », choisissez le dépôt.
   Render lit `render.yaml` et crée le serveur et la base de données.
3. Quand c'est en ligne, dans Render, ouvrez le service → « Shell » et tapez :
   `python manage.py createsuperuser` (choisissez un identifiant et un mot de passe pour le tailleur).
4. Donnez aux clients l'adresse du site (ex. `https://mesure-tailleur.onrender.com`).
   Le tailleur va sur la même adresse et clique « Espace tailleur ».

Une fois en ligne, les demandes de tous les téléphones arrivent chez le tailleur.

### Réglages (variables d'environnement)

| Nom | Rôle |
|---|---|
| `SECRET_KEY` | Clé secrète (Render la crée tout seul). |
| `DATABASE_URL` | Base PostgreSQL (Render la remplit tout seul). Sans elle : fichier SQLite. |
| `ALLOWED_HOSTS` | Votre nom de domaine si vous en avez un (ex. `mesure.mondomaine.mg`). |
| `JOURS_PHOTOS` | Durée de conservation des photos, en jours (90 par défaut). |

### Autre hébergeur

Tout hébergeur Python marche (PythonAnywhere, un VPS, un hébergeur malgache…) :

```bash
cd serveur
pip install -r requirements.txt
python manage.py migrate
python manage.py collectstatic --noinput
python manage.py createsuperuser
gunicorn config.wsgi --bind 0.0.0.0:8000
```

Le site doit être en **https** (sinon la caméra ne marche pas sur téléphone).
Pour effacer les photos expirées sans attendre que le tailleur ouvre la liste :
`python manage.py purger_photos` (à lancer une fois par jour si possible).

### Essayer sur votre ordinateur

```bash
cd serveur
pip install -r requirements.txt
DEBUG=1 python manage.py migrate
DEBUG=1 python manage.py createsuperuser
DEBUG=1 python manage.py runserver
```

Puis ouvrez http://localhost:8000.

## Points à savoir

- **Données hors de Madagascar** : Render héberge en Europe (Francfort). La loi 2014-038
  (art. 20) encadre ce transfert ; il faut aussi déclarer le traitement à la CMIL. À vérifier
  avant d'ouvrir aux vrais clients. Un hébergeur à Madagascar éviterait la question.
- **Téléchargement** : la première fois, chaque téléphone télécharge environ 24 Mo (outil
  d'analyse). Ensuite c'est gardé en mémoire.
- **Compte tailleur** : seuls les comptes « staff » créés avec `createsuperuser` (ou dans
  `/admin/`) voient les demandes.
- **Hypothèses** (marquées `HYPOTHÈSE` dans le code) : niveaux de poitrine / taille / ceinture /
  hanches, bas des fesses ≈ niveau de l'entrejambe, fourchettes plausibles, 90 jours de
  conservation. Toutes viennent du script de faisabilité.
- **Ce qui n'est pas encore fait** : femmes, mesures V1.1 (cou, bras, poignet, cuisse, genou,
  bas), envoi par WhatsApp/SMS, limite du nombre d'envois par minute contre les abus.
- **Non utilisés à cause des licences** : SMPL/SMPL-X, RMBG-2.0 ; les données BodyM
  (non commerciales) n'ont servi qu'au test, aucune correction n'en est tirée.

## Ce qui a été testé (16/12/2026)

- Calcul : mêmes résultats que le script Python sur la silhouette dessinée.
- Parcours complet dans Chrome (taille téléphone) : consentement → photos → résultat → envoi →
  connexion du tailleur → validation → suppression, avec le serveur Django.
- Apprentissage de la correction sur des données fictives.
- **Pas encore testé** sur de vraies photos de clients debout, ni sur un téléphone réel.
