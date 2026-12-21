---
trigger: always_on
---

# Nettoyage systématique du code mort

À chaque demande de **suppression** d'une fonctionnalité ou de **modification structurelle / refonte** sur ce projet :
1. Effectuer systématiquement une passe de nettoyage sur l'ensemble des fichiers impactés (frontend et backend).
2. Supprimer tout code mort qui ne doit plus persister : imports inutilisés, états/handlers orphelins, routes backend obsolètes, champs ou badges UI devenus sans objet, et fichiers résiduels.
3. Vérifier l'absence de doublons ou de références cassées avant de conclure (build + tests).
