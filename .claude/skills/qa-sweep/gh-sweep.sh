#!/usr/bin/env bash
# Every GitHub call the qa-sweep skill makes, and nothing else.
#
# The skill pre-approves this script instead of `gh api`. A pattern on
# `gh api` can't hold: permission rules match the start of a command, and
# `gh api -X GET <url> -X POST ...` takes the last method, so a pre-approved
# read could write. The sweep also reads issue bodies that anyone can write.
# This script decides what each call may do.
#
#   gh-sweep.sh read [--paginate] <endpoint> [options]...
#       A GET of one of the endpoints the sweep reads: a repository's issues
#       or labels (repos/<owner>/<repo>/issues..., .../labels...), or
#       search/issues. Not a URL: gh api sends an absolute one anywhere.
#       Refuses any option that sets the method or a header, reads a file
#       into the request, or names another host (-X, --method, -H, --header,
#       -F, --field, --input, --hostname, or a short-flag group holding X, H
#       or F), and any later argument that looks like a URL, then runs
#       `gh api --method GET` with the rest. gh api takes exactly one
#       endpoint, so no later argument can be another. Parameters go in -f
#       (raw fields), which a GET sends as the query.
#   gh-sweep.sh create-label <owner/repo>
#       Creates the qa-sweep label.
#   gh-sweep.sh file <owner/repo> <title>
#       Files the sweep issue, labelled qa-sweep, with the body read from
#       stdin. Prints the number, the URL, and whether the label was applied.
#   gh-sweep.sh close <owner/repo> <number>
#       Closes the issue as completed, only if it is an open issue (not a
#       pull request, which the issues endpoint also returns), carries the
#       qa-sweep label, and its body starts with "Swept commit:".

set -euo pipefail

die() {
  echo "gh-sweep.sh: $*" >&2
  exit 2
}

repo_arg() {
  [[ $1 =~ ^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$ ]] || die "not an owner/repo: $1"
}

[ $# -ge 1 ] || die "usage: gh-sweep.sh read|create-label|file|close ..."
cmd=$1
shift

case $cmd in
  read)
    pre=()
    if [ "${1:-}" = "--paginate" ]; then
      pre=(--paginate)
      shift
    fi
    [ $# -ge 1 ] || die "usage: gh-sweep.sh read [--paginate] <endpoint> [options]"
    endpoint=$1
    shift
    [[ $endpoint =~ ^(repos/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+/(issues|labels)([/?].*)?|search/issues(\?.*)?)$ ]] ||
      die "read: not an endpoint the sweep reads: $endpoint"
    # A dot segment could walk out of those paths where the server
    # normalises it; the sweep's endpoints have none.
    [[ $endpoint != *..* && $endpoint != *%2[Ee]* ]] || die "read: no dot segments: $endpoint"
    for a in "$@"; do
      case $a in
        --method | --method=* | --header | --header=* | --input | --input=* | \
          --field | --field=* | --hostname | --hostname=*)
          die "$a is not allowed in read" ;;
        --*) ;;
        -*[XHF]*) die "$a is not allowed in read" ;;
        [A-Za-z]*://*) die "read: a URL is not allowed: $a" ;;
      esac
    done
    # ${pre[@]+...}: an empty array is an unbound variable under set -u
    # before Bash 4.4 (macOS /bin/bash is 3.2).
    exec gh api --method GET ${pre[@]+"${pre[@]}"} "$endpoint" "$@"
    ;;
  create-label)
    [ $# -eq 1 ] || die "usage: gh-sweep.sh create-label <owner/repo>"
    repo_arg "$1"
    exec gh api --method POST "repos/$1/labels" -f name=qa-sweep -f color=5319e7 \
      -f description="Findings of the daily QA sweep" --jq .name
    ;;
  file)
    [ $# -eq 2 ] || die "usage: gh-sweep.sh file <owner/repo> <title> < body"
    repo_arg "$1"
    exec gh api --method POST "repos/$1/issues" -f 'labels[]=qa-sweep' -f title="$2" \
      -F body=@- --jq '.number, .html_url, ([.labels[].name] | index("qa-sweep") != null)'
    ;;
  close)
    [ $# -eq 2 ] || die "usage: gh-sweep.sh close <owner/repo> <number>"
    repo_arg "$1"
    [[ $2 =~ ^[0-9]+$ ]] || die "not an issue number: $2"
    ok=$(gh api --method GET "repos/$1/issues/$2" --jq \
      '.state == "open" and ([.labels[].name] | index("qa-sweep") != null)
       and ((.body // "") | startswith("Swept commit:"))
       and .pull_request == null')
    [ "$ok" = "true" ] || die "issue $2 is not an open qa-sweep issue; not closed"
    exec gh api --method PATCH "repos/$1/issues/$2" -f state=closed \
      -f state_reason=completed --jq '.state'
    ;;
  *)
    die "unknown command: $cmd"
    ;;
esac
