#!/bin/sh
# Redeploy on the box, keeping visitors' comments: the database lives in the image, so a plain rebuild would reset it.
# Comments travel through stdout/stdin, never through files in the container.
set -e
cd "$(dirname "$0")/.."
git pull -q
docker exec kpulse-demo python -c "import sqlite3,json;c=sqlite3.connect('/app/data/demo.db');c.row_factory=sqlite3.Row;print(json.dumps([dict(r) for r in c.execute('select * from comments')]))" > /tmp/kpulse-comments.json
test -s /tmp/kpulse-comments.json  # an empty export means stop, not rebuild
(cd deploy && docker compose up -d --build)
sleep 10
docker exec -i kpulse-demo python -c "
import sqlite3,json,sys
c=sqlite3.connect('/app/data/demo.db')
for r in json.load(sys.stdin):
    c.execute('insert or replace into comments(%s) values (%s)' % (','.join(r), ','.join('?'*len(r))), list(r.values()))
c.commit()" < /tmp/kpulse-comments.json
echo "redeployed; comments kept"
