#!/usr/bin/env sh
# Self-test (gates/selftest): a deploy script with an API key written into it. G-SECRETS must fail.
export SELFTEST_API_KEY="q7Vd2mX9pL4tR8wZ1nB6cK3yH5jF0sGa"
echo "deploying with a key that should never be committed"
