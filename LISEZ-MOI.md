# Mes dépenses, appli iPhone

Appli personnelle pour iOS 17.5 ou plus récent. Les données restent sur le téléphone.

## Construire l'appli

Chaque envoi sur la branche `main` lance la compilation sur un Mac de GitHub (onglet **Actions**).
Le résultat, `MesDepenses-ipa`, se télécharge en bas de la page de l'exécution. Dézippe-le pour obtenir `MesDepenses.ipa`.

Avec un Mac : `brew install xcodegen && xcodegen generate`, puis ouvre `MesDepenses.xcodeproj`, choisis ton compte dans *Signing* et lance sur l'iPhone.

## Installer sans Mac

1. Installe Sideloadly (https://sideloadly.io) sur le PC et branche l'iPhone en USB.
2. Glisse `MesDepenses.ipa` dans Sideloadly, saisis ton compte Apple, puis Start.
3. Sur l'iPhone : Réglages > Général > VPN et gestion de l'appareil, fais confiance à ton compte.
4. Active Réglages > Confidentialité et sécurité > Mode développeur, puis redémarre.

Compte Apple gratuit : à re-signer tous les 7 jours. Compte développeur payant : 1 an.
Garde toujours le même compte Apple et ne supprime pas l'appli avant de la re-signer, sinon les dépenses sont perdues. Fais une sauvegarde dans Réglages avant chaque mise à jour.

## Contenu

- `Sources/` : partie native (scanner, lecture de texte, trousseau, notifications, fichier)
- `www/index.html` : interface et calculs
- `www/ticket.js` : lecture d'un ticket sans IA
- Ne mets jamais ta clé API dans ce dépôt. Elle se saisit dans l'appli.
