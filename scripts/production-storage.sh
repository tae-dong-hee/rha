#!/usr/bin/env bash
set -euo pipefail
[[ ${GITHUB_REF:-} == refs/heads/production && ${RHA_STAGE:-} == prod ]]
source "$(dirname "${BASH_SOURCE[0]}")/deployment-target.sh"
[[ $(aws sts get-caller-identity --query Account --output text) == "$ACCOUNT" ]]
export AWS_DEFAULT_REGION="$REGION"

if [[ $1 == artwork ]]; then
  # Serve the same files through the web image. The backup bucket stays private.
  for file in frontend/public/studio/home-1/*.png; do
    key=${file#frontend/public/}
    checksum=$(openssl dgst -sha256 -binary "$file" | openssl base64 -A)
    object=(--bucket "rha-prod-$ACCOUNT" --expected-bucket-owner "$ACCOUNT" --key "$key")
    if ! result=$(aws s3api put-object "${object[@]}" --body "$file" --content-type image/png \
        --checksum-sha256 "$checksum" --if-none-match '*' 2>&1); then
      if [[ $result != *PreconditionFailed* ]]; then echo "$result" >&2; exit 1; fi
      result=$(aws s3api head-object "${object[@]}" --checksum-mode ENABLED)
    fi
    jq -e --arg sum "$checksum" '.ChecksumSHA256 == $sum' <<<"$result" >/dev/null
    echo "Verified $key"
  done
  exit 0
fi

[[ $1 == retention ]]
validate_image backend "$BACKEND"
validate_image frontend "$FRONTEND"
repo=(--repository-name "$REPOSITORY" --registry-id "$ACCOUNT")
policy='{"rules":[{"rulePriority":1,"description":"Keep the 10 newest production images","selection":{"tagStatus":"any","countType":"imageCountMoreThan","countNumber":10},"action":{"type":"expire"}}]}'
read_policy() {
  aws ecr get-lifecycle-policy "${repo[@]}" --query lifecyclePolicyText --output text
}
if old=$(read_policy 2>&1); then
  # Do not overwrite unrelated rules.
  jq -e '.rules | length == 1 and .[0].selection.tagStatus == "any" and
    .[0].selection.countType == "imageCountMoreThan" and .[0].action.type == "expire"' <<<"$old" >/dev/null
  if jq -e '.rules[0].selection.countNumber == 10' <<<"$old" >/dev/null; then
    echo "Production retention already set to 10"
    exit 0
  fi
elif [[ $old != *LifecyclePolicyNotFoundException* ]]; then
  echo "$old" >&2
  exit 1
fi

# Check the active pair and a previous image for each service before enabling expiry.
images=$(aws ecr describe-images "${repo[@]}" --output json)
jq -e --arg web "${FRONTEND##*@}" --arg api "${BACKEND##*@}" '
  .imageDetails | sort_by(.imagePushedAt) | reverse |
  (all(.[].imageTags[]?; test("^(frontend|backend)-"))) and
  (.[0:10] | map(.imageDigest) | contains([$web,$api])) and
  (.[0:10] | map(select(any(.imageTags[]?; startswith("frontend-")))) | length >= 2) and
  (.[0:10] | map(select(any(.imageTags[]?; startswith("backend-")))) | length >= 2)
' <<<"$images" >/dev/null
aws ecr start-lifecycle-policy-preview "${repo[@]}" --lifecycle-policy-text "$policy" >/dev/null
for attempt in {1..30}; do
  preview=$(aws ecr get-lifecycle-policy-preview "${repo[@]}" --output json)
  [[ $(jq -r .status <<<"$preview") == COMPLETE ]] && break
  sleep 5
done
jq -e --arg web "${FRONTEND##*@}" --arg api "${BACKEND##*@}" '
  .status == "COMPLETE" and all(.previewResults[]; .imageDigest != $web and .imageDigest != $api)
' <<<"$preview" >/dev/null
jq .summary <<<"$preview"
aws ecr put-lifecycle-policy "${repo[@]}" --lifecycle-policy-text "$policy" >/dev/null
read_policy | jq -e '.rules[0].selection.countNumber == 10'
