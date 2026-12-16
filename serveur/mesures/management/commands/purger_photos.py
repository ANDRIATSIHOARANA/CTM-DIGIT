from django.core.management.base import BaseCommand

from mesures.views import purger_photos


class Command(BaseCommand):
    help = "Supprime les photos dont la durée de conservation est dépassée."

    def handle(self, *args, **opts):
        self.stdout.write(f"{purger_photos()} demande(s) nettoyée(s).")
