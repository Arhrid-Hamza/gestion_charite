# Rapport DevOps - Gestion Charite

**Projet :** Gestion Charite  
**Cadre :** Projet DevOps individuel EMSI  
**Date :** 26 decembre 2026

## 1. Objectif

Ce travail ajoute une chaine DevOps au projet existant : automatiser la verification du code, construire et scanner des images Docker, preparer leur publication et leur deploiement Kubernetes, puis surveiller l'application. Les fonctionnalites metier du site restent portees par le projet existant.

## 2. Architecture et changements

### Application et conteneurs

- `Dockerfile.backend` construit le backend Spring Boot, ajoute un endpoint de sante et execute le processus avec un utilisateur non privilegie.
- `Dockerfile.frontend` construit l'application Vite et la sert via Nginx non privilegie. Nginx transmet les requetes `/api` au backend.
- `docker-compose.yml` orchestre frontend, backend et MongoDB pour le poste local, avec un profil optionnel d'observabilite.
- Les valeurs locales sont lues depuis `.env`. Les fichiers de secrets locaux sont ignores par Git et exclus du contexte Docker.

### Integration et livraison continues

Le workflow `.github/workflows/ci-cd.yml` se lance lors d'un push ou d'une pull request vers `main` ou `master`, et peut aussi etre lance manuellement pour une livraison production.

1. Le job backend demarre MongoDB, utilise Java 21 et execute `./mvnw -B verify`. Maven lance les tests existants et JaCoCo produit la couverture.
2. Le job frontend installe les dependances avec `npm ci`, lance ESLint puis le build TypeScript/Vite.
3. Trivy analyse le depot pour les vulnerabilites, erreurs de configuration et secrets detectables.
4. Les controles IaC valident Terraform, rendent les manifests Kubernetes Kustomize et verifient la syntaxe Ansible.
5. CodeQL analyse le backend Java/Kotlin et le frontend JavaScript/TypeScript.
6. Docker construit les images backend et frontend et Trivy bloque une image si une vulnerabilite critique connue non corrigee est trouvee.
7. Apres un push valide, les images sont publiees dans GitHub Container Registry (GHCR) avec des tags derives du commit et de la branche. Une pull request ne publie pas d'image.
8. Le staging peut se deployer automatiquement apres activation explicite. La production se lance manuellement et peut exiger l'approbation configuree dans l'environnement GitHub.

Le workflow `.github/workflows/codeql.yml` ajoute une analyse CodeQL programmee chaque semaine, en plus des analyses liees aux changements de code.

### Infrastructure, deploiement et exploitation

- Terraform prepare un reseau AWS et une machine Ubuntu avec volume EBS protege pour K3s; Ansible installe les prerequis et K3s.
- Kustomize fournit les environnements development, staging et production. Les manifests comprennent probes de disponibilite, limites de ressources, autoscaling HPA, Ingress et NetworkPolicies.
- Prometheus collecte les metriques et applique les alertes. Grafana presente les dashboards; Loki et Alloy collectent les journaux.
- Les secrets applicatifs et le kubeconfig doivent etre injectes dans les environnements, jamais commites dans Git.

## 3. Tests et verifications

| Verification | Resultat observe | Commentaire |
| --- | --- | --- |
| Frontend `npm run lint` | Reussi, 0 erreur | 5 avertissements ESLint preexistants restent a corriger. |
| Frontend `npm run build` | Reussi | TypeScript et Vite ont produit `frontend/dist`. |
| Configuration Docker Compose avec observabilite | Reussie | `docker compose --profile observability config --quiet` a termine sans erreur. |
| Maven `verify` avec Java 21 dans Docker | Reussi | 1 test execute, 0 echec, 0 erreur. JaCoCo a genere le rapport; `BUILD SUCCESS`. |
| Tests Kubernetes / cloud | Non executes sur un cluster | Les manifests sont prepares, mais aucun cluster AWS n'a ete provisionne dans ce travail. |

Le test Maven a ete execute dans un conteneur Java 21 avec MongoDB et s'est termine par `BUILD SUCCESS`. Le rapport JaCoCo est genere dans `backend/target/site/jacoco/`. La CI GitHub lancera le meme `verify` avec MongoDB de service et conservera le rapport comme artefact `backend-coverage`. L'execution distante du workflow reste a confirmer une fois les changements pousses sur GitHub.

## 4. Etapes pour utiliser la livraison

1. Verifier localement les variables de `.env.example` et garder les vrais secrets dans `.env` ignore par Git.
2. Creer les variables GitHub `VITE_PAYPAL_CLIENT_ID` et `VITE_STRIPE_PUBLISHABLE_KEY` pour le build frontend lorsque ces integrations sont requises.
3. Pousser les changements vers `master` ou ouvrir une pull request. Dans **GitHub > Actions**, ouvrir **CI and CD** et examiner chaque job. Un job rouge doit etre corrige avant publication.
4. Dans **Actions > CI and CD > Backend build, tests, coverage**, telecharger l'artefact `backend-coverage` apres le job Maven pour consulter le rapport JaCoCo.
5. Apres un push valide sur la branche par defaut, verifier le job **Publish versioned images** et les paquets dans GitHub > Packages.
6. Pour staging, creer l'environnement `staging`, y ajouter le secret `KUBE_CONFIG`, puis activer la variable `ENABLE_STAGING_DEPLOY=true`. Les valeurs des integrations frontend doivent aussi etre definies.
7. Pour production, creer l'environnement GitHub `production`, ajouter son secret `KUBE_CONFIG` et configurer les approbateurs necessaires. Lancer manuellement **CI and CD** sur le commit voulu et choisir la cible `production`.
8. Surveiller le rollout avec `kubectl rollout status`. En cas d'echec, revenir a la revision precedente avec `kubectl rollout undo deployment/backend` et la meme commande pour `frontend`, dans le namespace vise.

## 5. Limites et prerequis restants

- `JAVA_HOME` local pointe vers un ancien JDK 11 absent; le test Maven a donc ete lance dans Docker avec Java 21. Le workflow GitHub installe egalement Java 21.
- Remplacer les domaines `.example.com`, fournir DNS et certificats TLS, et creer les secrets MongoDB et application dans chaque namespace avant un vrai deploiement Kubernetes.
- Configurer `KUBE_CONFIG` et l'acces de lecture GHCR dans les environnements GitHub. Aucun deploiement externe ne peut reussir avant cette configuration.
- Le provisionnement Terraform AWS n'a pas ete applique. La machine cible est une configuration de demonstration; son cout et ses limites doivent etre verifies avant creation.
- Le recepteur local Alertmanager n'envoie pas de notification email ou Slack tant qu'un canal n'est pas configure.

## 6. Fichiers a consulter

- Workflow CI/CD : `.github/workflows/ci-cd.yml`
- Workflow CodeQL : `.github/workflows/codeql.yml`
- Guide d'exploitation detaille : `docs/DEVOPS.md`
- Docker local : `docker-compose.yml`, `Dockerfile.backend`, `Dockerfile.frontend`
- Kubernetes : `deploy/k8s/`
- Terraform et Ansible : `infra/`
- Monitoring : `monitoring/` et `deploy/monitoring/k8s/`

