#!/usr/bin/env python3
"""
Builds NoxChart's extra deep-sky catalogs from the Stellarium DSO catalog
(nebulae/default/catalog.txt + names.dat, https://github.com/stellarium/stellarium,
GPL-2.0-or-later; compiled from the original published catalogs).

Outputs (public/data):
  dsos-extra.json     objects NOT already in NoxChart's NGC/IC/Messier/Caldwell/dark-nebula
                      data: Sharpless, vdB, RCW, LDN, LBN, Collinder, Melotte, Trumpler, Stock,
                      Ruprecht, vdB-Ha, vdBH, DWB, Cederblad, Barnard, Arp, Hickson, Abell (ACO)
                      galaxy clusters, planetary nebulae (PN G / PK), Galactic SNRs, VV …
  dsos-galaxies.json  galaxies that only have PGC / UGC / ESO / VV designations (deep zoom)
  dso-xids.json       { "NGC 7000": "Sh2-117|LBN 373|…", … } extra designations for objects
                      NoxChart already has (search + info window)

Tuple layout = DsoTuple in src/data/catalogLoader.ts plus one trailing field:
  [id, altId, type, ra, dec, mag, majAx, minAx, pa, name, koName, con, xids("a|b|c")]

Usage: python3 scripts/build-extra-dso-catalogs.py <stellarium>/nebulae/default
"""
import json
import math
import os
import re
import sys

SRC = sys.argv[1] if len(sys.argv) > 1 else 'nebulae/default'
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'public', 'data')

COLS = ['NGC', 'IC', 'M', 'C', 'B', 'Sh2', 'vdB', 'RCW', 'LDN', 'LBN', 'Cr', 'Mel', 'PGC', 'UGC',
        'Ced', 'Arp', 'VV', 'PK', 'PN G', 'SNR G', 'ACO', 'HCG', 'ESO', 'vdBH', 'DWB', 'Tr', 'St',
        'Ru', 'vdB-Ha']

# Display format of each designation
def fmt(cat, v):
    v = v.strip()
    if cat == 'Sh2':
        return f'Sh2-{v}'
    if cat == 'PK':
        return f'PK {v}'
    if cat == 'PN G':
        return f'PN G{v}'
    if cat == 'SNR G':
        return f'SNR G{v}'
    if cat == 'vdB-Ha':
        return f'vdB-Ha {v}'
    if cat == 'NGC' or cat == 'IC':
        return f'{cat} {v}'
    if cat == 'M':
        return f'M{v}'
    if cat == 'C':
        return f'C{v}'
    return f'{cat} {v}'

# Primary designation for objects outside NGC/IC/M
PRIMARY_ORDER = ['B', 'Sh2', 'Cr', 'Mel', 'Tr', 'St', 'Ru', 'vdB', 'vdB-Ha', 'vdBH', 'RCW', 'LBN',
                 'LDN', 'Ced', 'DWB', 'Arp', 'HCG', 'PN G', 'PK', 'SNR G', 'ACO', 'VV', 'UGC',
                 'ESO', 'PGC']
GALAXY_ONLY = {'PGC', 'UGC', 'ESO', 'VV'}

GALAXY_T = {'Gx', 'G', 'AGx', 'rG', 'IG', 'IG2', 'IG3', 'ClG', 'CGG', 'SCG', 'GiG', 'PoG', 'GxCL',
            'MGr', 'RG', 'QSO', 'Q?', 'Bla', 'BLL'}
NEB_T = {'HII', 'EN', 'BN', 'RN', 'RNe', 'GNe', 'C+N', 'NB', 'ISM', 'bub', 'SFR', 'EmO', 'REG',
         'NB', 'CGb'}
DARK_T = {'DN', 'DNe', 'MoC'}
OC_T = {'OC', 'CL', 'Cl', 'OpC', 'SA', 'MoC?'}
PN_T = {'PN', 'PN?', 'PPN', 'PNB'}
SNR_T = {'SNR', 'SR?', 'SNRG'}
NEBULA_CATS = {'Sh2', 'vdB', 'RCW', 'LBN', 'Ced', 'DWB', 'vdBH', 'PN G', 'PK', 'SNR G', 'LDN', 'B'}


def map_type(t, ids):
    if t in GALAXY_T:
        return 'GX'
    if t in DARK_T:
        return 'DARK'
    if t in NEB_T:
        return 'DN'
    if t in PN_T:
        return 'PN'
    if t in SNR_T:
        return 'SNR'
    if t == 'GC':
        return 'GC'
    if t in OC_T:
        return 'OC'
    # Stars / unknown: keep only when a nebula catalog lists them (the nebulosity is the object)
    if 'PN G' in ids or 'PK' in ids:
        return 'PN'
    if 'SNR G' in ids:
        return 'SNR'
    if 'LDN' in ids or 'B' in ids:
        return 'DARK'
    if ids.keys() & {'Sh2', 'vdB', 'RCW', 'LBN', 'Ced', 'DWB', 'vdBH'}:
        return 'DN'
    if ids.keys() & {'Cr', 'Mel', 'Tr', 'St', 'Ru', 'vdB-Ha'}:
        return 'OC'
    if ids.keys() & {'Arp', 'HCG', 'ACO', 'VV', 'UGC', 'PGC', 'ESO'}:
        return 'GX'
    return None


def pseudo_mag(cat, typ, size):
    """Visibility magnitude for objects without a catalogued magnitude (drives the zoom level
    at which they appear): larger objects show earlier."""
    base = {
        'Sh2': 10.0, 'RCW': 11.0, 'LBN': 13.0, 'Ced': 11.5, 'DWB': 13.0, 'vdB': 11.5, 'vdBH': 12.0,
        'B': 10.5, 'LDN': 12.5, 'Cr': 9.5, 'Mel': 9.0, 'Tr': 10.5, 'St': 10.0, 'Ru': 11.0,
        'vdB-Ha': 11.5, 'PN G': 14.0, 'PK': 14.0, 'SNR G': 12.5, 'ACO': 15.0, 'HCG': 14.0,
        'Arp': 14.0, 'VV': 15.0, 'UGC': 15.0, 'ESO': 15.5, 'PGC': 16.5,
    }.get(cat, 12.0)
    s = max(0.5, size or 0.5)
    # ±: 10' objects keep the base; 100' objects show ~1.5m earlier; 1' objects ~1.5m later.
    # The faint, very numerous survey catalogs (LBN, LDN, DWB) gain less from size: their
    # large entries are mostly faint, extended glows or clouds.
    k = 0.6 if cat in ('LBN', 'LDN', 'DWB') else 1.5
    return round(max(6.0, min(18.5, base - k * math.log10(s / 10.0))), 2)


def num(s):
    try:
        v = float(s)
        return v if math.isfinite(v) else 0.0
    except ValueError:
        return 0.0


def load_names():
    out = {}
    prefix_map = {'NGC': 'NGC', 'IC': 'IC', 'M': 'M', 'C': 'C', 'B': 'B', 'SH2': 'Sh2', 'VDB': 'vdB',
                  'RCW': 'RCW', 'LDN': 'LDN', 'LBN': 'LBN', 'CR': 'Cr', 'MEL': 'Mel', 'PGC': 'PGC',
                  'UGC': 'UGC', 'CED': 'Ced', 'ARP': 'Arp', 'VV': 'VV', 'PK': 'PK', 'PNG': 'PN G',
                  'SNRG': 'SNR G', 'ACO': 'ACO', 'HCG': 'HCG', 'ESO': 'ESO', 'VDBH': 'vdBH',
                  'DWB': 'DWB', 'TR': 'Tr', 'ST': 'St', 'RU': 'Ru', 'VDBHA': 'vdB-Ha'}
    for line in open(os.path.join(SRC, 'names.dat'), encoding='utf-8'):
        if line.startswith('#') or len(line) < 21:
            continue
        pre = line[0:5].strip().upper()
        oid = line[5:20].strip()
        m = re.search(r'_\("(.*?)"\)', line)
        if not m or pre not in prefix_map:
            continue
        key = (prefix_map[pre], oid.lstrip('0') or oid)
        out.setdefault(key, m.group(1))
    return out


def norm(code):
    return re.sub(r'[\s\-_]+', '', code.lower())


def main():
    names = load_names()

    # Designations NoxChart already has
    have = set()
    for f in ('dsos-bright.json', 'dsos-deep.json', 'dark-nebulae.json'):
        for t in json.load(open(os.path.join(DATA, f), encoding='utf-8')):
            for v in (t[0], t[1]):
                if v:
                    have.add(norm(v))
    for c in json.load(open(os.path.join(DATA, 'caldwell.json'), encoding='utf-8')):
        for v in (c.get('id'), c.get('altId'), c.get('caldwellId')):
            if v:
                have.add(norm(v))

    extra, galaxies, xids = [], [], {}
    for line in open(os.path.join(SRC, 'catalog.txt'), encoding='utf-8'):
        if line.startswith('#') or not line.strip():
            continue
        f = line.rstrip('\n').split('\t')
        f += [''] * (45 - len(f))
        ids = {}
        for i, c in enumerate(COLS):
            v = f[16 + i].strip()
            if v and v != '0':
                ids[c] = v
        if not ids:
            continue
        codes = [fmt(c, v) for c, v in ids.items()]
        known = [c for c in codes if norm(c) in have]
        if known or ids.keys() & {'NGC', 'IC', 'M', 'C'}:
            # Already in NoxChart: only remember the other designations of that object.
            anchor = None
            for c in ('M', 'NGC', 'IC', 'C', 'B', 'LDN'):
                if c in ids and norm(fmt(c, ids[c])) in have:
                    anchor = fmt(c, ids[c])
                    break
            if anchor is None and known:
                anchor = known[0]
            if anchor:
                others = [c for c in codes if norm(c) != norm(anchor) and not (c.startswith('PGC') and len(codes) > 4)]
                if ids.get('ACO'):
                    others.append(f"Abell {ids['ACO']}")
                if others:
                    cur = xids.setdefault(anchor, [])
                    for o in others:
                        if o not in cur:
                            cur.append(o)
            continue

        typ = map_type(f[5].strip(), ids)
        if typ is None:
            continue
        ra, dec = num(f[1]), num(f[2])
        bmag, vmag = num(f[3]), num(f[4])
        maj, mn, pa = num(f[7]), num(f[8]), num(f[9])
        if mn <= 0:
            mn = maj
        prim_cat = next((c for c in PRIMARY_ORDER if c in ids), None)
        if prim_cat is None:
            continue
        primary = fmt(prim_cat, ids[prim_cat])
        alt_cat = next((c for c in PRIMARY_ORDER if c in ids and c != prim_cat), None)
        alt = fmt(alt_cat, ids[alt_cat]) if alt_cat else ''
        rest = [fmt(c, v) for c, v in ids.items() if c not in (prim_cat, alt_cat)]
        if 'ACO' in ids:
            rest.append(f"Abell {ids['ACO']}")
        mag = vmag if 0 < vmag < 30 and vmag != 99 else (bmag if 0 < bmag < 30 and bmag != 99 else 0)
        # Nebula catalogs carry no integrated magnitude (LDN lists an opacity class, vdB the
        # illuminating star): their visibility comes from their size instead.
        if not mag or typ in ('DN', 'DARK', 'SNR'):
            mag = pseudo_mag(prim_cat, typ, maj)
        name = ''
        for c in [prim_cat] + [k for k in ids if k != prim_cat]:
            n = names.get((c, ids[c].lstrip('0') or ids[c]))
            if n:
                name = n
                break
        tup = [primary, alt, typ, round(ra, 4), round(dec, 4), round(mag, 2), round(maj, 2),
               round(mn, 2), int(pa), name, '', '', '|'.join(rest)]
        if set(ids) <= GALAXY_ONLY and typ == 'GX' and mag >= 12:
            # Faint PGC/UGC/ESO-only galaxies: separate file, loaded only when zoomed in deep.
            if (0 < vmag < 30 or 0 < bmag < 30 or name) and mag <= 17.0:
                galaxies.append(tup)
        else:
            extra.append(tup)

    extra.sort(key=lambda t: t[5])
    galaxies.sort(key=lambda t: t[5])
    compact = dict(separators=(',', ':'), ensure_ascii=False)
    json.dump(extra, open(os.path.join(DATA, 'dsos-extra.json'), 'w', encoding='utf-8'), **compact)
    json.dump(galaxies, open(os.path.join(DATA, 'dsos-galaxies.json'), 'w', encoding='utf-8'), **compact)
    json.dump({k: '|'.join(v) for k, v in xids.items()},
              open(os.path.join(DATA, 'dso-xids.json'), 'w', encoding='utf-8'), **compact)
    print('extra', len(extra), 'galaxies', len(galaxies), 'xids', len(xids))


if __name__ == '__main__':
    main()
