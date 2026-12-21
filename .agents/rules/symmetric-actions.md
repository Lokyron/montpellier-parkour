---
trigger: always_on
---

# Symétrie des actions & anticipation des actions inverses

Lorsqu'une nouvelle fonctionnalité ou action métier est demandée sur ce projet (ex. attribuer, activer, ajouter, publier, lier) :
1. **Anticiper l'action inverse** : vérifier systématiquement si l'utilisateur/admin aura besoin de pouvoir défaire, retirer, désactiver, annuler ou supprimer ce qui vient d'être créé.
2. **Proposer avant d'implémenter** : ne pas ajouter de fonctionnalité superflue sans accord — signaler explicitement l'action inverse pertinente à l'utilisateur pour qu'il la valide (ou la refuse) avant ou pendant l'implémentation.
