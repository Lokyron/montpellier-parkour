---
trigger: always_on
---

# Suivi automatique du build Docker après push GitHub

À chaque fois que des modifications sont commitées et poussées sur GitHub (`origin/main`) :
1. **Monitorer le build Docker GitHub Actions** (`docker.yml`) via `gh run list --limit 3` puis `gh run watch <run-id> --exit-status` jusqu'à ce que la création et publication de l'image réussissent.
2. **Prévenir l'utilisateur** dès que l'image est publiée sur GHCR pour qu'il puisse lancer `deploy-docker-update` sur son PVE.
