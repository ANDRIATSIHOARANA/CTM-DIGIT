from django.contrib import admin

from .models import Demande, Reglage


@admin.register(Demande)
class DemandeAdmin(admin.ModelAdmin):
    list_display = ("ref", "nom", "telephone", "statut", "cree")
    search_fields = ("ref", "nom", "telephone")
    list_filter = ("statut",)
    exclude = ("photo_face", "photo_profil")


admin.site.register(Reglage)
