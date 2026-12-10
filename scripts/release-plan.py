"""Plan publication from Git history and trusted, successful verification runs.

No Cloudflare credentials are needed here. Missing evidence => full validation.
Receipts bind the tested checkout tree, not the PR title or a user assertion.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

REPO = os.environ.get("GITHUB_REPOSITORY", "")
WORKFLOW = ".github/workflows/publicar.yml"
RECEIPT = "release-validation.json"


def git(*args):
    return subprocess.check_output(["git", *args])


def gh(path):
    return json.loads(subprocess.check_output(
        ["gh", "api", path], stderr=subprocess.DEVNULL, timeout=25))


def fingerprint(ref="HEAD"):
    digest = hashlib.sha256()
    for entry in git("ls-tree", "-r", "-z", ref).split(b"\0"):
        if not entry:
            continue
        name = entry.split(b"\t", 1)[1]
        if name == WORKFLOW.encode():
            # Release marker comments are the only allowed difference.
            body = git("show", ref + ":" + WORKFLOW)
            body = b"\n".join(line for line in body.split(b"\n")
                             if not line.startswith((b"# Release ", b"# Trigger release:")))
            digest.update(b"workflow\0" + body + b"\0")
        else:
            digest.update(entry + b"\0")
    return digest.hexdigest()


def runs(workflow, event=None):
    suffix = "&event=" + event if event else ""
    return gh(f"repos/{REPO}/actions/workflows/{workflow}/runs?status=success&per_page=20{suffix}")["workflow_runs"]


def ancestor(ref):
    return bool(re.fullmatch(r"[0-9a-f]{40}", ref or "")) and subprocess.run(
        ["git", "merge-base", "--is-ancestor", ref, "HEAD"],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL).returncode == 0


def published_base():
    for run in runs("publicar.yml"):
        if run.get("head_branch") != "main" or not ancestor(run.get("head_sha")):
            continue
        jobs = gh(f"repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100")["jobs"]
        for job in jobs:
            completed = {s["name"] for s in job.get("steps", []) if s.get("conclusion") == "success"}
            if {"Publicar Worker", "Verificar loja V3 publicada sem criar pedidos ou cobranças"} <= completed:
                return run["head_sha"]
    return None


def classify(paths):
    if not paths:
        return "visual"
    if all(re.fullmatch(r"public/(css/[^/]+\.css|images/.+\.(?:webp|png|jpe?g|svg|gif|ico)|fonts/.+)|assets/store-covers/.+|assets/store-gallery/.+", p, re.I)
           or p == WORKFLOW for p in paths):
        return "visual"
    if all(p.startswith(("public/", "tests/", "docs/", "assets/")) or p in (
            WORKFLOW, "scripts/prepare-store-covers.py", "scripts/prepare-store-gallery.py") for p in paths):
        return "functional"
    return "structural"


def validated_receipt():
    expected = fingerprint()
    for run in runs("v3-verify.yml", "pull_request"):
        if run.get("event") != "pull_request" or run.get("conclusion") != "success":
            continue
        if (run.get("head_repository") or {}).get("full_name") != REPO:
            continue
        links = run.get("pull_requests") or gh(f"repos/{REPO}/commits/{run['head_sha']}/pulls")
        for linked in links:
            pr = gh(f"repos/{REPO}/pulls/{linked['number']}")
            if not pr.get("merged") or pr["base"]["ref"] != "main":
                continue
            if (pr["head"].get("repo") or {}).get("full_name") != REPO:
                continue
            if pr["head"]["sha"] != run.get("head_sha"):
                continue
            if not ancestor(pr.get("merge_commit_sha")):
                continue
            try:
                with tempfile.TemporaryDirectory() as dest:
                    subprocess.run(["gh", "run", "download", str(run["id"]), "--repo", REPO,
                                    "--name", "release-validation-" + str(run["id"]), "--dir", dest],
                                   check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=45)
                    proof = json.loads((Path(dest) / RECEIPT).read_text())
                if (proof.get("run_id") == str(run["id"])
                    and proof.get("attempt") == str(run.get("run_attempt", 1))
                    and proof.get("repository") == REPO
                    and proof.get("head") == pr["head"]["sha"]
                    and proof.get("pr") == str(pr["number"])
                    and proof.get("checks") == "syntax,unit,migrations,browser"
                    and proof.get("fingerprint") == expected):
                    jobs = gh(f"repos/{REPO}/actions/runs/{run['id']}/jobs?per_page=100")["jobs"]
                    needed = {"Conferir sintaxe e imports", "Testar regras de publicação",
                              "Testes automatizados", "Validar migrations em SQLite (sem produção)",
                              "Navegação Chromium (essencial ou auditoria manual)", "Guardar recibo para publicação"}
                    if any(needed <= {s["name"] for s in j.get("steps", [])
                                      if s.get("conclusion") == "success"} for j in jobs):
                        return run["id"]
            except (OSError, ValueError, subprocess.SubprocessError):
                continue
    return None


def output(**values):
    with open(os.environ["GITHUB_OUTPUT"], "a") as f:
        for k, v in values.items():
            f.write(f"{k}={v}\n")


def plan():
    base = None
    receipt = None
    try:
        base = published_base()
    except (OSError, ValueError, KeyError, subprocess.SubprocessError):
        print("No verified production baseline; conservative scope.")
    changed = [] if not base else [p.decode() for p in git(
        "diff", "--name-only", "-z", base, "HEAD").split(b"\0") if p]
    scope = classify(changed) if base else "structural"
    added = [] if not base else [p.decode().removeprefix("migrations/") for p in git(
        "diff", "--diff-filter=A", "--name-only", "-z", base, "HEAD", "--", "migrations/").split(b"\0") if p]
    Path(".release-new-migrations.json").write_text(json.dumps(added))
    if scope != "structural" and os.environ.get("FORCE_FULL") != "true":
        try:
            receipt = validated_receipt()
        except (OSError, ValueError, KeyError, subprocess.SubprocessError):
            print("No verifiable receipt; running validation locally.")
    output(scope=scope, reuse="true" if receipt else "false", receipt=receipt or "none")
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as f:
        f.write(f"## Plano de publicação\nEscopo: {scope}. Base: {base or 'não confirmada'}.\n"
                + (f"Validação reaproveitada do run {receipt} (árvore idêntica).\n" if receipt
                   else "Validação local obrigatória; sem recibo idêntico aprovado.\n"))


def pending():
    text = Path("/tmp/libri-migrations-list.txt").read_text()
    if "No migrations to apply!" in text:
        names = []
    else:
        names = sorted(set(re.findall(r"\b\d{4}_[A-Za-z0-9_-]+\.sql\b", text)))
        if not names or not all((Path("migrations") / n).is_file() for n in names):
            raise SystemExit("Estado das migrations não reconhecido: publicação bloqueada.")
    preflight = os.environ.get("PREFLIGHT") == "true"
    apply = os.environ.get("APPLY_MIGRATIONS") == "true"
    manual = os.environ.get("GITHUB_EVENT_NAME") == "workflow_dispatch"
    message = os.environ.get("COMMIT_MESSAGE", "")
    new = json.loads(Path(".release-new-migrations.json").read_text())
    cleanup = "0027_retired_flow_drive_cleanup.sql" in names
    if names and not preflight:
        if "[sem-migracoes]" in message or (manual and not apply):
            raise SystemExit("Migrations pendentes sem autorização de aplicação.")
        if not manual and not set(names) <= set(new):
            raise SystemExit("Migrations pendentes fora das novas migrations da release; revisão manual obrigatória.")
        if cleanup and "[limpeza-d1-flow-drive]" not in message:
            raise SystemExit("Limpeza D1 exige autorização e auditoria específicas.")
    output(pending="true" if names else "false", cleanup="true" if cleanup else "false")
    print(f"Migrations pendentes: {len(names)}.")


def receipt():
    Path(RECEIPT).write_text(json.dumps({
        "run_id": os.environ["GITHUB_RUN_ID"], "attempt": os.environ.get("GITHUB_RUN_ATTEMPT", "1"), "repository": REPO,
        "head": os.environ["PR_HEAD"], "pr": os.environ["PR_NUMBER"],
        "checkout_sha": git("rev-parse", "HEAD").decode().strip(),
        "checks": "syntax,unit,migrations,browser",
        "fingerprint": fingerprint()
    }))


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("command", choices=["plan", "pending", "receipt", "fingerprint"])
    args = parser.parse_args()
    if args.command == "fingerprint":
        print(fingerprint())
    else:
        globals()[args.command]()
