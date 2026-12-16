from django.contrib import admin
from django.urls import path

from mesures import views

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/etat", views.etat),
    path("api/connexion", views.connexion),
    path("api/deconnexion", views.deconnexion),
    path("api/demandes", views.demandes),
    path("api/demandes/<str:ref>", views.demande),
    path("api/calibration", views.calibration),
]
