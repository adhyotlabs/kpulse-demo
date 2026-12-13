#!/bin/sh
# Redeploy on the box, keeping visitors' comments: the database lives in the image, so a plain rebuild would reset it.
set -e
cd "$(dirname "$0")/.."
git pull -q
docker exec kpulse-demo python -c "import sqlite3,json;c=sqlite3.connect('/app/data/demo.db');c.row_factory=sqlite3.Row;json.dump([dict(r) for r in c.execute('select * from comments')],open('/tmp/comments.json','w'))"
docker cp kpulse-demo:/tmp/comments.json /tmp/kpulse-comments.json
(cd deploy && docker compose up -d --build)
sleep 10
docker cp /tmp/kpulse-comments.json kpulse-demo:/tmp/comments.json
docker exec kpulse-demo python -c "
import sqlite3,json
c=sqlite3.connect('/app/data/demo.db')
for r in json.load(open('/tmp/comments.json')):
    c.execute('insert or replace into comments(%s) values (%s)' % (','.join(r), ','.join('?'*len(r))), list(r.values()))
c.commit()"
echo "redeployed; comments kept"
