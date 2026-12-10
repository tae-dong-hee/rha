# Shared by the runner and instance. Source before reading secrets or calling SSM.
case "${RHA_STAGE:-dev}" in
  dev)
    export RHA_MAIL_PUBLIC_URL=https://15.164.24.35
    ACCOUNT=592193418739
    REPOSITORY=r.ha_dev
    INSTANCE=i-0d4ab82e506bfbac9
    ;;
  prod)
    export RHA_MAIL_PUBLIC_URL=https://3.36.22.178
    ACCOUNT=710911221548
    REPOSITORY=r.ha_prod
    INSTANCE=i-0f7d70096621fa386
    ;;
  *) echo "Unknown deployment environment" >&2; return 1 ;;
esac
REGION=ap-northeast-2
ECR_REGISTRY="$ACCOUNT.dkr.ecr.$REGION.amazonaws.com"
PARAMETER_PREFIX="/rha/${RHA_STAGE:-dev}"

validate_image() {
  local service=$1 image=$2 prefix tag
  case "$service" in frontend|backend) ;; *) return 1 ;; esac
  prefix="$ECR_REGISTRY/$REPOSITORY:$service-"
  [[ $image == "$prefix"* ]] || return 1
  tag=${image#"$prefix"}
  if [[ ${RHA_STAGE:-dev} == prod ]]; then
    [[ $tag =~ ^[0-9]+\.[0-9]+\.[0-9]+(-r[0-9]+)?@sha256:[0-9a-f]{64}$ ]]
  else
    [[ $tag =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]]
  fi
}
