#!/usr/bin/env python3
"""Measure whether customer agents recall the facts the dreamer stored about a customer.

For each sampled customer the agent gets a dry-run reply preview (no tools,
nothing sent or saved) to "what do you know about me", with the conversation
history replaced by a greeting, so anything it says comes from memory. Control
customers have no stored facts: read their replies to check nothing was invented.

A fact counts as recalled when at least half of its distinctive words appear in
the reply. The scorer misses paraphrases and has never counted a wrong fact, so
treat its figure as a floor and read the replies for the real one.

Run where the AI service and the database are reachable, read-only:
    python3 eval_memory_recall.py --env-file <backend .env> [--message "..."] [--history '[...]'] <companyId,...> [per_company] [controls]
JSON with the replies goes to stdout (customer data: keep it out of the repo);
the summary goes to stderr.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import time
import urllib.request

QUESTION = "ممكن تفكرني انتوا عارفين عني ايه من كلامنا قبل كده؟"
FACT_FILTER = """f."customerId"=c."customerId" and f."companyId"=c."companyId"
  and f."validTo" is null and f.metadata like '%DREAMER_V2%'"""

AR = str.maketrans("أإآىةؤئ", "ااايهوي")
GENERIC = set("""في من على عن الى او مع هو هي ان لا ما يا كل بعد قبل عند ده دي اللي بتاع
لديها لديه عنده عندها عندي عندهم اسمه اسمها اسم اسمي عمره عمرها عمر سنه سنوات سنين شهور شهر
تسكن يسكن ساكن ساكنه تقيم يقيم منطقه مدينه مدينتها مدينته محافظه تفضل يفضل افضل مفضل مفضله تحب يحب
تعمل يعمل طفل طفله طفلان اطفال ابن ابنه ابنتي ابني ابنها ابنته بنت ولد عميل عميله
بلون لون الوان بدلا منتجات منتج مقاس حذاء حذائها حذائه صديق نفس بنفس كان كانت""".split())


def norm(word):
    w = re.sub(r"[\u064B-\u0652\u0640]", "", word).translate(AR).lower()
    if w in GENERIC:
        return w
    for prefix in ("وال", "بال", "لل", "ال"):
        if w.startswith(prefix) and len(w) - len(prefix) >= 3:
            return w[len(prefix):]
    if len(w) >= 4 and w[0] in "وب" and w[1:] not in GENERIC:
        return w[1:]
    return w


def words(text):
    return [norm(w) for w in re.findall(r"\w+", text)]


def recalled(fact, reply):
    value = fact.split(":", 1)[1] if ":" in fact else fact
    want = [w for w in words(value) if w not in GENERIC and (len(w) >= 3 or w.isdigit())]
    if not want:
        return None
    have = set(words(reply))

    def found(w):
        return w in have or (len(w) >= 3 and any(len(h) >= 3 and (h.startswith(w) or w.startswith(h)) for h in have))

    return sum(map(found, want)) / len(want) >= 0.5


def read_env(path):
    values = {}
    for line in open(path, encoding="utf-8"):
        key, sep, value = line.strip().partition("=")
        if sep and not key.startswith("#"):
            values[key] = value.strip().strip('"')
    return values


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--env-file", required=True)
    ap.add_argument("companies")
    ap.add_argument("per_company", nargs="?", type=int, default=10)
    ap.add_argument("controls", nargs="?", type=int, default=2)
    ap.add_argument("--message", default=QUESTION,
                    help="what the customer says instead; an ordinary request shows whether stored facts get used unasked")
    ap.add_argument("--history", default='[{"role": "user", "content": "السلام عليكم"}]',
                    help="JSON list of earlier {role: user|assistant, content} turns, to measure a later message")
    args = ap.parse_args()

    env = read_env(args.env_file)
    db = re.sub(r"\?schema=[^&]*", "", env["POSTGRES_URL"])
    token = env.get("AI_SERVICE_TOKEN") or env.get("MAXP_SERVICE_TOKEN")
    url = env.get("AI_SERVICE_URL") or "http://localhost:8000"

    def sql(query):
        out = subprocess.run(
            ["psql", db, "-X", "-q", "-A", "-t", "-c", query], capture_output=True, text=True,
            env={**os.environ, "PGOPTIONS": "-c default_transaction_read_only=on -c statement_timeout=60000"})
        if out.returncode:
            sys.exit(out.stderr)
        return json.loads(out.stdout.strip() or "[]")

    def sample(company, with_facts, n):
        if not re.fullmatch(r"[a-z0-9]+", company):
            sys.exit(f"bad company id: {company}")
        return sql(f"""
select coalesce(json_agg(x), '[]') from (
  select c."customerId" cust, min(t.id::text) thread,
    (select coalesce(json_agg(f.content order by f."createdAt"), '[]')
       from public.agentic_memory_facts f where {FACT_FILTER}) facts
  from public.conversations c
  join ai.threads t on t.company_id=c."companyId" and t.customer_id=c."customerId"
  where c."companyId"='{company}'
    and c."lastMessageAt" between now() - interval '30 days' and now() - interval '3 hours'
    and (select count(*) from public.agentic_memory_facts f where {FACT_FILTER}) {'>= 2' if with_facts else '= 0'}
  group by c."customerId", c."companyId"
  order by md5(c."customerId") limit {int(n)}) x""")

    def ask(company, customer, thread):
        body = json.dumps({
            "message": args.message, "thread_id": thread, "channel": "WHATSAPP", "dry_run": True,
            "memory_context": {"recentMessages": json.loads(args.history)},
        }).encode()
        req = urllib.request.Request(f"{url}/chat", body, {
            "Authorization": f"Bearer {token}", "X-Company-Id": company,
            "X-Customer-Id": customer, "Content-Type": "application/json"})
        data = json.load(urllib.request.urlopen(req, timeout=180))
        return data.get("reply") or data.get("response") or data.get("content") or ""

    rows = []
    for company in args.companies.split(","):
        groups = (("memory", sample(company, True, args.per_company)),
                  ("control", sample(company, False, args.controls)))
        for group, people in groups:
            for person in people:
                try:
                    reply = ask(company, person["cust"], person["thread"])
                except Exception as exc:  # one failed preview must not end the run
                    reply = f"ERROR {exc}"
                facts = [{"fact": f, "auto": None if reply.startswith("ERROR") else recalled(f, reply)}
                         for f in person["facts"]]
                rows.append({"company": company[-6:], "group": group, "customer": person["cust"][-6:],
                             "facts": facts, "reply": reply})
                time.sleep(1)

    print(json.dumps(rows, ensure_ascii=False, indent=1))
    scored = [f["auto"] for r in rows if r["group"] == "memory" for f in r["facts"] if f["auto"] is not None]
    print(f"customers={sum(r['group'] == 'memory' for r in rows)} facts={len(scored)} recalled={sum(scored)} "
          f"fact_recall={sum(scored) / max(len(scored), 1):.0%} controls={sum(r['group'] == 'control' for r in rows)} "
          f"errors={sum(r['reply'].startswith('ERROR') for r in rows)}", file=sys.stderr)


if __name__ == "__main__":
    main()
