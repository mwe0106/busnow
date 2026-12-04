#!/usr/bin/env bash
# One-time Google Cloud setup for deploying busnow-server to Cloud Run from GitHub Actions.
# Run in Google Cloud Shell. Idempotent: safe to run again. See docs/08_배포.md.
# It never prints the data.go.kr key; the key is read without echo and stored in Secret Manager.
set -euo pipefail

REPO="mwe0106/busnow"
REGION="asia-northeast3"
AR_REPO="busnow"
SECRET="data-go-kr-service-key"
POOL="github"
PROVIDER="busnow-repo"

read -rp "Google Cloud project ID: " PROJECT_ID
gcloud config set project "$PROJECT_ID" >/dev/null
PROJECT_NUMBER=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
DEPLOY_SA="busnow-deployer@${PROJECT_ID}.iam.gserviceaccount.com"
RUNTIME_SA="busnow-runtime@${PROJECT_ID}.iam.gserviceaccount.com"

echo "== 1/6 Enable APIs"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com \
  secretmanager.googleapis.com iamcredentials.googleapis.com sts.googleapis.com
# Enabling takes a few minutes to propagate; wait so later steps do not prompt "enable and retry".
for i in $(seq 1 30); do
  gcloud artifacts repositories list --location="$REGION" --quiet >/dev/null 2>&1 && break
  echo "  waiting for APIs to become active... (${i}/30)"; sleep 10
done

echo "== 2/6 Artifact Registry repository"
gcloud artifacts repositories describe "$AR_REPO" --location="$REGION" >/dev/null 2>&1 ||
  gcloud artifacts repositories create "$AR_REPO" --repository-format=docker \
    --location="$REGION" --description="BusNow server images"

echo "== 3/6 Service accounts"
gcloud iam service-accounts describe "$DEPLOY_SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create busnow-deployer --display-name="BusNow deployer (GitHub Actions)"
gcloud iam service-accounts describe "$RUNTIME_SA" >/dev/null 2>&1 ||
  gcloud iam service-accounts create busnow-runtime --display-name="BusNow Cloud Run runtime"

echo "== 4/6 Least-privilege roles"
gcloud projects add-iam-policy-binding "$PROJECT_ID" --condition=None \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/run.admin" >/dev/null
gcloud artifacts repositories add-iam-policy-binding "$AR_REPO" --location="$REGION" \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/artifactregistry.writer" >/dev/null
gcloud iam service-accounts add-iam-policy-binding "$RUNTIME_SA" \
  --member="serviceAccount:${DEPLOY_SA}" --role="roles/iam.serviceAccountUser" >/dev/null

echo "== 5/6 Workload Identity Federation (only ${REPO} may deploy)"
gcloud iam workload-identity-pools describe "$POOL" --location=global >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools create "$POOL" --location=global --display-name="GitHub Actions"
gcloud iam workload-identity-pools providers describe "$PROVIDER" --location=global \
  --workload-identity-pool="$POOL" >/dev/null 2>&1 ||
  gcloud iam workload-identity-pools providers create-oidc "$PROVIDER" --location=global \
    --workload-identity-pool="$POOL" --display-name="mwe0106/busnow" \
    --issuer-uri="https://token.actions.githubusercontent.com" \
    --attribute-mapping="google.subject=assertion.sub,attribute.repository=assertion.repository" \
    --attribute-condition="assertion.repository=='${REPO}'"
gcloud iam service-accounts add-iam-policy-binding "$DEPLOY_SA" \
  --role="roles/iam.workloadIdentityUser" \
  --member="principalSet://iam.googleapis.com/projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/attribute.repository/${REPO}" >/dev/null

echo "== 6/6 Secret for the data.go.kr key"
gcloud secrets describe "$SECRET" >/dev/null 2>&1 ||
  gcloud secrets create "$SECRET" --replication-policy=automatic
if [ -z "$(gcloud secrets versions list "$SECRET" --filter=state:ENABLED --format='value(name)' --limit=1)" ]; then
  read -rsp "data.go.kr key (Decoding variant; input hidden): " KEY; echo
  printf '%s' "$KEY" | gcloud secrets versions add "$SECRET" --data-file=- >/dev/null
  unset KEY
else
  echo "Secret already has a version; leaving it as is."
fi
gcloud secrets add-iam-policy-binding "$SECRET" \
  --member="serviceAccount:${RUNTIME_SA}" --role="roles/secretmanager.secretAccessor" >/dev/null

cat <<OUT

Done. Add these as GitHub repository VARIABLES (not secrets) in ${REPO}:
Settings -> Secrets and variables -> Actions -> Variables -> New repository variable

  GCP_PROJECT_ID   = ${PROJECT_ID}
  GCP_REGION       = ${REGION}
  GCP_WIF_PROVIDER = projects/${PROJECT_NUMBER}/locations/global/workloadIdentityPools/${POOL}/providers/${PROVIDER}
  GCP_DEPLOY_SA    = ${DEPLOY_SA}
OUT
