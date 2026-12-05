## Sécurité avant production

- Gate : `node security/gate.mjs preprod` (script `security:preprod`). Déploiement local : `node security/gate.mjs deploy -- <commande>`.
- Audit complet exigé avant première mise en production, release importante, déploiement sensible, et après modification de l'auth, des permissions, des paiements, des API ou des données, ou correction d'une faille importante.
- Ne pas modifier `security/` ni le workflow `security-gate` pour faire passer un contrôle ; toute exception est décidée par écrit par la personne propriétaire.
