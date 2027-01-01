#!/bin/sh
# The free database sometimes misses a connection for a few seconds. One miss should not cancel a release.
export PRISMA_SCHEMA_DISABLE_ADVISORY_LOCK=1
for wait in 10 25 0; do
  prisma migrate deploy && exit 0
  [ "$wait" = 0 ] || { echo "Trying the database again in $wait seconds"; sleep "$wait"; }
done
exit 1
