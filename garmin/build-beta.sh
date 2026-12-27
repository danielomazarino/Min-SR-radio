#!/usr/bin/env bash
# Run with monkeyc on PATH and a PKCS#8 DER signing key outside the repo.
set -euo pipefail
umask 077
key=$(realpath "${1:?Pass the developer key path}")
out=$(realpath -m "${2:?Pass the output .iq path}")
here=$(cd "$(dirname "$0")" && pwd)
fingerprint=$(openssl pkey -inform DER -in "$key" -pubout -outform DER | sha256sum | cut -d' ' -f1)
if [[ $fingerprint != d7ce6e27ad18b69c2cf1ad5f2c58ef2ad0cc084ee2eec6953d1cfa523def65cf ]]; then
    echo "Wrong signing key for Min Radio beta" >&2
    exit 1
fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cd "$work"
cp -R "$here"/{source,resources,monkey.jungle} .
python3 - "$here" <<'PY'
import sys
import xml.etree.ElementTree as ET
from pathlib import Path
src = Path(sys.argv[1])
ns = 'http://www.garmin.com/xml/connectiq'
ET.register_namespace('iq', ns)
tree = ET.parse(src / 'manifest.xml')
app = tree.find(f'{{{ns}}}application')
if app.get('id') != 'a6d6bf8208aa455685727ca835136fc8':
    sys.exit('Unexpected beta app ID')
products = app.find(f'{{{ns}}}products')
wanted = set((src / 'beta-devices.txt').read_text().split())
if 'fr965' not in wanted or not wanted <= {p.get('id') for p in products}:
    sys.exit('Invalid beta device list')
for product in list(products):
    if product.get('id') not in wanted:
        products.remove(product)
tree.write('manifest.xml', encoding='utf-8')
PY
monkeyc -e -r -f monkey.jungle -o "$work/MinRadio.iq" -y "$key"
test -s MinRadio.iq
install -m 600 MinRadio.iq "$out"
