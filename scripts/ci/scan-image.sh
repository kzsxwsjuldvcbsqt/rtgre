#!/usr/bin/env bash
# Analyse une image avec Trivy et la compare à l'image de référence, la dernière publiée.
#
# Une vulnérabilité HIGH ou CRITICAL que l'image apporte fait échouer l'analyse. Celle que la
# référence porte déjà est signalée sans bloquer : retenir l'image laisserait la même vulnérabilité
# en ligne, sans la mise à jour du site. Elle part avec une prochaine reconstruction, chaque lundi
# au plus tard, dès que son correctif est publié.
#
#   scripts/ci/scan-image.sh <image>
#
# Variables facultatives :
#   REFERENCE_IMAGE   image de comparaison ; absente ou illisible, toute vulnérabilité bloque
#   IMAGE_PLATFORM    plateforme analysée (défaut : linux/arm64, celle des nœuds)
#
# Les exceptions sont justifiées et datées dans .trivyignore.yaml.
set -euo pipefail

image=$1
platform=${IMAGE_PLATFORM:-linux/arm64}
reference=${REFERENCE_IMAGE:-}

# Une vulnérabilité par ligne : identifiant et paquet, puis sévérité et versions.
vulnerabilities() {
  trivy image --platform "$platform" --scanners vuln --severity HIGH,CRITICAL --quiet \
    --format json "$1" |
    jq --raw-output '.Results[]?.Vulnerabilities[]? |
      "\(.VulnerabilityID) \(.PkgName)\t\(.Severity), \(.InstalledVersion), corrigée en \(.FixedVersion // "attente")"' |
    sort --unique
}

found=$(vulnerabilities "$image")
known=
if [ -n "$reference" ] && ! known=$(vulnerabilities "$reference"); then
  echo "::warning::$reference est illisible : toute vulnérabilité bloque."
  known=
fi

added=0
kept=0
while IFS=$'\t' read -r vulnerability details; do
  if [ -z "$vulnerability" ]; then
    continue
  fi
  if cut --fields 1 <<< "$known" | grep --quiet --line-regexp --fixed-strings "$vulnerability"; then
    kept=$((kept + 1))
    echo "::warning::$vulnerability ($details) : déjà dans $reference."
  else
    added=$((added + 1))
    echo "::error::$vulnerability ($details) : nouvelle."
  fi
done <<< "$found"

echo "$image : $added vulnérabilité(s) nouvelle(s), $kept déjà présente(s)."
[ "$added" -eq 0 ]
