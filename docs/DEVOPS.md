# Livraison DevOps - Gestion Charite

Ce dossier met en place le cahier des charges EMSI sur le dépôt existant, sans changer les fonctions métier. La cible cloud fournie est un petit cluster K3s à un nœud sur AWS pour un environnement pédagogique/staging. Il n'est pas haute disponibilité et AWS facture l'instance et le stockage tant qu'ils restent créés.

## Architecture livrée

```text
Push / pull request
  -> GitHub Actions: Maven tests + JaCoCo, npm lint/build, CodeQL, Trivy
  -> images backend et frontend scannées puis publiées dans GHCR
  -> déploiement staging (opt-in) ou production manuel avec approbation GitHub

Terraform AWS -> VPC, subnet public, règles réseau, SSH key pair, EC2 chiffré
Ansible -> prérequis Ubuntu et version K3s épinglée
Kubernetes -> frontend, backend, MongoDB, probes, HPA et ingress Traefik
Prometheus + Alertmanager + Grafana -> métriques, règles et tableaux de bord
Loki + Grafana Alloy -> collecte des logs des pods Kubernetes
```

Les secrets applicatifs ne sont pas copiés dans l'image ni dans Git. Les fichiers `.env`, `frontend/.env`, `backend/src/main/resources/application-local.properties`, les fichiers Terraform locaux et les kubeconfigs sont ignorés par Git.

## CI et contrôles de sécurité

`.github/workflows/ci-cd.yml` s'exécute sur les pushes et pull requests vers `main` ou `master` :

1. démarre MongoDB et lance `./mvnw -B verify` avec un rapport JaCoCo;
2. installe le frontend, lance ESLint puis le build Vite;
3. analyse les dépendances, les secrets et les configurations avec Trivy;
4. valide Terraform, rend les trois overlays Kustomize et vérifie la syntaxe Ansible;
5. construit les deux images et refuse une image contenant une vulnérabilité critique connue;
6. publie des tags SHA et branche dans GHCR après un push (pas sur les pull requests).

`.github/workflows/codeql.yml` ajoute l'analyse SAST Java/Kotlin et JavaScript/TypeScript sur push, pull request et chaque semaine.

Dans GitHub, active la protection de `master` (ou `main`) et exige les checks CI, CodeQL et IaC. Ajoute les variables de dépôt `VITE_PAYPAL_CLIENT_ID` et `VITE_STRIPE_PUBLISHABLE_KEY` (valeurs publiques) pour intégrer les fournisseurs dans le frontend conteneurisé. Pour la livraison staging automatique, ajoute la variable de dépôt `ENABLE_STAGING_DEPLOY=true`, crée l'environnement GitHub `staging` et ajoute son secret `KUBE_CONFIG`. Pour production, lance le workflow **CI and CD** manuellement sur le commit voulu, crée l'environnement `production`, configure son secret `KUBE_CONFIG`, puis active les approbateurs requis dans les paramètres d'environnement.

Le kubeconfig doit pointer vers le cluster K3s et rester un secret GitHub. Le cluster a aussi besoin d'un secret `ghcr-pull` avec un token GitHub `read:packages` si les images GHCR restent privées.

## Lancer le stack local

Copie `.env.example` en `.env`, puis renseigne les clés Google, Stripe, PayPal et un mot de passe Grafana local. Le frontend containerisé passe par Nginx (`:3000`) qui relaie `/api` vers le backend (`:8080`). MongoDB n'est publié que sur la boucle locale.

```powershell
Copy-Item .env.example .env
docker compose --profile observability up --build -d
```

| Service | Adresse locale |
| --- | --- |
| Application | `http://localhost:3000` |
| API backend | `http://localhost:8080` |
| Santé backend | `http://localhost:8080/actuator/health` |
| Métriques backend | `http://localhost:8080/actuator/prometheus` |
| Prometheus | `http://localhost:9090` |
| Alertmanager | `http://localhost:9093` |
| Grafana | `http://localhost:3001` |
| Loki | `http://localhost:3100` |
| Alloy UI | `http://localhost:12345` |

Grafana provisionne Prometheus et Loki et importe le dashboard **Gestion Charite - Overview**. Alloy lit le fichier de logs backend depuis un volume partagé. Prometheus possède trois alertes: backend inaccessible, taux 5xx élevé et p95 supérieur à 300 ms. L'Alertmanager local les affiche; configure un receiver email/Slack dans `monitoring/alertmanager/alertmanager.yml` avant d'attendre des notifications externes.

Arrêter les services sans supprimer les données : `docker compose --profile observability down`. Supprimer également les volumes de données : `docker compose --profile observability down -v`.

## Terraform et Ansible sur AWS

Le code est dans `infra/terraform/aws` et `infra/ansible`. Il utilise une seule VM Ubuntu 24.04 `t3.large` avec un volume EBS chiffré, une IP publique, SSH limité au CIDR admin et seulement HTTP/HTTPS ouverts au trafic public. Ce choix est destiné à une démonstration/staging; adapte instance, taille disque, CIDR, disponibilité et sauvegardes avant un usage réel. Ne lance pas `apply` sans vérifier les coûts estimés du compte AWS.

Prérequis locaux : AWS CLI authentifié, Terraform 1.14+, Ansible, la collection `ansible.posix` (`ansible-galaxy collection install -r infra/ansible/requirements.yml`) et une paire de clés SSH. La clé publique est fournie à Terraform; la clé privée ne quitte pas la machine.

```powershell
./infra/provision.ps1 `
  -AdminCidr "YOUR_PUBLIC_IP/32" `
  -PublicKeyPath "$HOME/.ssh/id_ed25519.pub" `
  -PrivateKeyPath "$HOME/.ssh/id_ed25519" `
  -AwsRegion "eu-west-1"
```

Le script demande la confirmation Terraform avant de créer les ressources, puis Ansible installe K3s. Le port Kubernetes `6443` n'est pas publié sur Internet. Pour l'administrer, ouvre un tunnel SSH local vers `127.0.0.1:6443`, puis récupère `/etc/rancher/k3s/k3s.yaml` via SSH avec sudo. Garde le kubeconfig local et ne le committe pas.

L'état Terraform local sert au premier déploiement individuel. Pour un état distant verrouillé, crée d'abord un bucket S3 chiffré avec versioning, copie `infra/terraform/aws/backend.s3.tf.example` vers `backend.tf`, remplace le nom du bucket puis lance `terraform init -migrate-state`. Le backend S3 utilise le verrouillage natif `use_lockfile`.

Pour supprimer les ressources cloud, depuis `infra/terraform/aws`, lance `terraform destroy` avec le même fichier `local.generated.tfvars` et confirme le plan.

## Déployer Kubernetes

Les manifests Kustomize ont trois namespaces isolés : `development`, `staging`, `production`. K3s fournit Traefik et metrics-server; les images sont publiées dans GHCR.

Avant le premier déploiement, crée les secrets dans le namespace choisi sans mettre les valeurs dans un fichier suivi par Git :

```powershell
kubectl create namespace gestion-charite-development
kubectl -n gestion-charite-development create secret generic database-secrets `
  --from-literal=mongodb-root-username="$env:MONGODB_ROOT_USERNAME" `
  --from-literal=mongodb-root-password="$env:MONGODB_ROOT_PASSWORD" `
  --from-literal=mongodb-uri="$env:SPRING_DATA_MONGODB_URI"
kubectl -n gestion-charite-development create secret generic app-secrets `
  --from-literal=google-client-id="$env:GOOGLE_CLIENT_ID" `
  --from-literal=google-client-secret="$env:GOOGLE_CLIENT_SECRET" `
  --from-literal=stripe-secret-key="$env:STRIPE_SECRET_KEY" `
  --from-literal=paypal-client-id="$env:PAYPAL_CLIENT_ID" `
  --from-literal=paypal-client-secret="$env:PAYPAL_CLIENT_SECRET"
```

Le MongoDB de Kubernetes exige l'URI avec authentification `authSource=admin`. Pour GHCR privé, crée également `ghcr-pull` dans chaque namespace avec un token GitHub `read:packages`; les Deployments le référencent déjà. Adapte les hôtes `.example.com` des overlays staging et production aux domaines/DNS réels, crée les secrets TLS indiqués (par exemple avec cert-manager), puis ajoute les callbacks correspondants dans Google Cloud Console. Les manifests n'exposent pas MongoDB ni l'API Kubernetes à Internet; NetworkPolicies limitent l'accès entrant backend/Mongo.

```powershell
kubectl apply -k deploy/k8s/overlays/development
kubectl -n gestion-charite-development rollout status deployment/backend
kubectl -n gestion-charite-development rollout status deployment/frontend
```

Le rollback applicatif est disponible avec `kubectl rollout undo deployment/backend` et la même commande pour `frontend`, dans le namespace visé. Le déploiement en production se fait via le job GitHub protégé par l'environnement `production`.

## Monitoring dans Kubernetes

Après installation du chart `kube-prometheus-stack` dans le namespace `observability`, utilise `deploy/monitoring/k8s/kube-prometheus-stack-values.yaml`. Crée `grafana-admin` dans ce namespace avec les clés `admin-user` et `admin-password`, puis applique les ressources avec `kubectl apply -k deploy/monitoring/k8s`. Importe le dashboard versionné avec `kubectl create configmap gestion-charite-dashboard --namespace observability --from-file=gestion-charite-overview.json=monitoring/grafana/provisioning/dashboards/json/gestion-charite-overview.json --dry-run=client -o yaml | kubectl label --local -f - grafana_dashboard=1 -o yaml | kubectl apply -f -`. Les ServiceMonitor/PrometheusRule surveillent les trois namespaces applicatifs; Alloy lit les logs par l'API Kubernetes avec des permissions limitées aux pods, namespaces et `pods/log`.

Pour tester trois alertes en soutenance, génère des requêtes HTTP vers l'app, arrête temporairement un pod backend, puis restaure-le. Vérifie les alertes dans Prometheus/Alertmanager et les logs dans Grafana Explore. Ne laisse pas les alertes de test actives.

