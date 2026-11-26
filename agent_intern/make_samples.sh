#!/bin/bash
set -e

if [ -z "$LLM_API_KEY" ]; then
    echo "LLM_API_KEY not set. Skipping sample generation."
    exit 0
fi

mkdir -p samples

echo "=== Sample 1: Simple research goal ==="
python agent.py "Find the population of Tokyo and calculate 10% of it" 2>&1 | tee samples/run1.log
cp report.md samples/report1.md 2>/dev/null || true
cp report.json samples/report1.json 2>/dev/null || true

echo "=== Sample 2: Multi-step calculation ==="
python agent.py "What is the square root of the sum of the first 10 prime numbers?" 2>&1 | tee samples/run2.log
cp report.md samples/report2.md 2>/dev/null || true
cp report.json samples/report2.json 2>/dev/null || true

echo "=== Sample 3: Injected failure ==="
python agent.py "Calculate 2 + 2" --inject-failure 2>&1 | tee samples/run3.log
cp report.md samples/report3.md 2>/dev/null || true
cp report.json samples/report3.json 2>/dev/null || true

echo "Samples written to samples/"