"""GitHub GraphQL helper: list discussion categories and create the launch announcement.

Runs through `gh api graphql --input`, so the query never passes through the PowerShell
argument parser (it strips double quotes and eats `$`).
"""

from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
GITHUB_MD = Path(__file__).resolve().parents[1] / "social" / "github.md"
OWNER, NAME = "DmitryLeLeE", "dither-studio"


def gh_graphql(query: str, variables: dict | None = None) -> dict:
    payload = {"query": query, "variables": variables or {}}
    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False, encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False)
        path = handle.name
    result = subprocess.run(["gh", "api", "graphql", "--input", path],
                            capture_output=True, text=True, encoding="utf-8", cwd=str(ROOT))
    Path(path).unlink(missing_ok=True)
    if result.returncode != 0:
        raise RuntimeError(result.stderr.strip() or result.stdout.strip())
    return json.loads(result.stdout)


def categories() -> list[dict]:
    data = gh_graphql(
        "query($owner:String!,$name:String!){"
        "repository(owner:$owner,name:$name){discussionCategories(first:20){nodes{id name}}}}",
        {"owner": OWNER, "name": NAME},
    )
    return data["data"]["repository"]["discussionCategories"]["nodes"]


def extract_announcement() -> tuple[str, str]:
    """Pull the title and the quoted body out of social/github.md section 1."""

    text = GITHUB_MD.read_text(encoding="utf-8")
    lines = text.split("\n")
    title = ""
    body_lines: list[str] = []
    in_body = False
    for line in lines:
        if line.startswith("**Title (unique):**"):
            title = line.split("`")[1].strip()
            continue
        if line.startswith("**Body (EN):**"):
            in_body = True
            continue
        if not in_body:
            continue
        if line.startswith("## "):
            break
        if line.startswith("> "):
            body_lines.append(line[2:])
        elif line.strip() == ">":
            body_lines.append("")
        elif line.strip() == "":
            body_lines.append("")
        elif body_lines:
            # непроцитированная строка после тела: раздел закончился
            break
    body = "\n".join(body_lines).strip()
    return title, body


def main() -> int:
    wanted = sys.argv[1] if len(sys.argv) > 1 else "list"
    if wanted == "list":
        for node in categories():
            print(node["name"], node["id"])
        return 0
    if wanted == "post":
        nodes = categories()
        by_name = {node["name"].lower(): node["id"] for node in nodes}
        category_id = (by_name.get("announcements") or by_name.get("general")
                       or nodes[0]["id"])
        title, body = extract_announcement()
        print(f"category: {category_id}\ntitle: {title}\nbody chars: {len(body)}")
        data = gh_graphql(
            "mutation($repo:ID!,$cat:ID!,$title:String!,$body:String!){"
            "createDiscussion(input:{repositoryId:$repo,categoryId:$cat,title:$title,body:$body})"
            "{discussion{url number title}}}",
            {"repo": repository_id(), "cat": category_id, "title": title, "body": body},
        )
        print(json.dumps(data, ensure_ascii=False, indent=1))
        return 0
    if wanted == "update":
        number = int(sys.argv[2])
        data = gh_graphql(
            "query($owner:String!,$name:String!,$n:Int!){repository(owner:$owner,name:$name)"
            "{discussion(number:$n){id}}}",
            {"owner": OWNER, "name": NAME, "n": number},
        )
        discussion_id = data["data"]["repository"]["discussion"]["id"]
        title, body = extract_announcement()
        print(f"update #{number}, body chars: {len(body)}")
        result = gh_graphql(
            "mutation($id:ID!,$body:String!){updateDiscussion(input:{discussionId:$id,body:$body})"
            "{discussion{url body}}}",
            {"id": discussion_id, "body": body},
        )
        posted = result["data"]["updateDiscussion"]["discussion"]
        print(f"{posted['url']} body chars now: {len(posted['body'])}")
        return 0
    raise SystemExit(f"unknown command {wanted}")


def repository_id() -> str:
    data = gh_graphql(
        "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){id}}",
        {"owner": OWNER, "name": NAME},
    )
    return data["data"]["repository"]["id"]


if __name__ == "__main__":
    raise SystemExit(main())
