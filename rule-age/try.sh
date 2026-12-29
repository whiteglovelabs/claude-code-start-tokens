#!/usr/bin/env bash
# Does what you wrote for Claude still help? The same task, with your file and without it, five times each; your own test decides.
#   bash rule-age/try.sh "<git folder>" <file to leave out> <model> "<task>" "<command that passes when the task is done>"
#   Keep that test out of the folder: Claude reads what lies there. CLAUDE_ARGS adds arguments for claude.
# It works on copies in a new temporary folder, which it names at the end. Each run costs what one such task costs you.
set -euo pipefail
[ $# -eq 5 ] || { sed -n '2,5p' "$0"; exit 2; }
from=$(cd "$1" && pwd) file=$2 model=$3 task=$4 check=$5 dir=$(mktemp -d)
[ -f "$from/$file" ] || { echo "no $file in $from"; exit 2; }
one() {
  local copy="$dir/$1-$2" said=fail
  git clone -q "$from" "$copy"; cd "$copy"
  [ "$1" = with ] || rm "$file"
  # plan-room: the reader runs this on a plan or key of their own
  if ! claude -p "$task" --model "$model" --permission-mode acceptEdits ${CLAUDE_ARGS:-} </dev/null >"$copy.txt" 2>&1; then said='no answer'
  elif sh -c "$check" >>"$copy.txt" 2>&1; then said=pass; fi
  echo "$1 $file: $said"
}
for i in 1 2 3 4 5; do for arm in with without; do one $arm $i & done; wait; done | sort | uniq -c
echo "$model. The copies and what each run said, yours to delete: $dir"
