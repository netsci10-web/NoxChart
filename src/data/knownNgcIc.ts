import { DeepSkyObject } from '../types/astronomy';

/**
 * Curated catalog of well-known, bright, easy-to-observe NGC/IC deep-sky showpieces
 * suitable for binoculars and small-to-medium telescopes (north & south skies).
 * Covers iconic open clusters, globular clusters, diffuse/emission nebulae,
 * planetary nebulae, supernova remnants, and bright galaxies.
 */
const KNOWN_NGC_IC_RAW: readonly string[] = [
  // Open Clusters (산개성단 — 쌍안경·소구경 대표 밝은 대상)
  'NGC 869',
  'NGC 884',
  'NGC 457',
  'NGC 663',
  'NGC 752',
  'NGC 1502',
  'NGC 1528',
  'NGC 1647',
  'NGC 1746',
  'NGC 1980',
  'NGC 1981',
  'NGC 2169',
  'NGC 2232',
  'NGC 2244',
  'NGC 2264',
  'NGC 2281',
  'NGC 2301',
  'NGC 2362',
  'NGC 2477',
  'NGC 2516',
  'NGC 2539',
  'NGC 2547',
  'NGC 3114',
  'NGC 3293',
  'NGC 3532',
  'NGC 4755',
  'NGC 5822',
  'NGC 6231',
  'NGC 6242',
  'NGC 6281',
  'NGC 6633',
  'NGC 6709',
  'NGC 6811',
  'NGC 6819',
  'NGC 6940',
  'NGC 7789',
  'IC 2391',
  'IC 2602',
  'IC 4665',
  'IC 4756',

  // Diffuse / Emission / Reflection Nebulae & SNRs (유명 성운·초신성 잔해)
  'NGC 281',
  'NGC 1499',
  'NGC 1973',
  'NGC 2024',
  'NGC 2070',
  'NGC 2174',
  'NGC 2238',
  'NGC 2359',
  'NGC 3372',
  'NGC 6888',
  'NGC 6960',
  'NGC 6992',
  'NGC 7000',
  'NGC 7023',
  'NGC 7380',
  'NGC 7635',
  'IC 434',
  'IC 443',
  'IC 1396',
  'IC 1805',
  'IC 1848',
  'IC 4592',
  'IC 4604',
  'IC 5070',
  'IC 5146',

  // Planetary Nebulae (밝고 관측하기 쉬운 행성상 성운)
  'NGC 246',
  'NGC 1360',
  'NGC 1514',
  'NGC 1535',
  'NGC 2392',
  'NGC 2440',
  'NGC 3132',
  'NGC 3242',
  'NGC 3918',
  'NGC 6210',
  'NGC 6369',
  'NGC 6543',
  'NGC 6572',
  'NGC 6781',
  'NGC 6818',
  'NGC 6826',
  'NGC 6905',
  'NGC 7008',
  'NGC 7009',
  'NGC 7027',
  'NGC 7293',
  'NGC 7662',
  'IC 418',

  // Globular Clusters (밝은 구상성단)
  'NGC 104',
  'NGC 288',
  'NGC 5139',
  'NGC 5466',
  'NGC 5986',
  'NGC 6229',
  'NGC 6397',
  'NGC 6752',
  'NGC 6934',

  // Galaxies (밝고 유명한 대표 은하)
  'NGC 55',
  'NGC 253',
  'NGC 292',
  'NGC 300',
  'NGC 891',
  'NGC 1023',
  'NGC 1316',
  'NGC 1399',
  'NGC 2403',
  'NGC 2683',
  'NGC 2841',
  'NGC 2903',
  'NGC 3184',
  'NGC 3521',
  'NGC 3628',
  'NGC 4038',
  'NGC 4244',
  'NGC 4438',
  'NGC 4490',
  'NGC 4565',
  'NGC 4631',
  'NGC 4725',
  'NGC 5128',
  'NGC 5907',
  'NGC 6503',
  'NGC 7331',
  'IC 342',
];

function normalizeKey(raw: string | undefined): string {
  return raw ? raw.replace(/\s+/g, '').toUpperCase() : '';
}

export const KNOWN_NGC_IC_KEY_SET: ReadonlySet<string> = new Set(
  KNOWN_NGC_IC_RAW.map((id) => normalizeKey(id))
);

export const KNOWN_NGC_IC_COUNT = KNOWN_NGC_IC_KEY_SET.size;

/**
 * Fallback Korean & English common names for famous NGC/IC targets
 * that do not already carry a koName/name in dsos-bright.json.
 */
const KNOWN_NGC_IC_FALLBACK_NAMES: Readonly<Record<string, { ko?: string; en?: string }>> = {
  NGC281: { ko: '팩맨 성운', en: 'Pacman Nebula' },
  NGC292: { ko: '소마젤란 은하', en: 'Small Magellanic Cloud' },
  NGC1316: { ko: '화로자리 A', en: 'Fornax A' },
  NGC1360: { ko: '울새알 성운', en: "Robin's Egg Nebula" },
  NGC1502: { ko: '켐블 폭포 성단', en: 'Jolly Roger Cluster' },
  NGC1514: { ko: '수정구슬 성운', en: 'Crystal Ball Nebula' },
  NGC1535: { ko: '클레오파트라의 눈', en: "Cleopatra's Eye" },
  NGC1973: { ko: '러닝맨 성운', en: 'Running Man Nebula' },
  NGC1980: { ko: '오리온 검 아래 성단', en: 'Lower Sword Cluster' },
  NGC1981: { ko: '오리온 검 위 성단', en: 'Upper Sword Cluster' },
  NGC2169: { ko: '37 성단', en: '37 Cluster' },
  NGC2174: { ko: '원숭이 머리 성운', en: 'Monkey Head Nebula' },
  NGC2238: { ko: '장미 성운', en: 'Rosette Nebula' },
  NGC2281: { ko: '부서진 심장 성단', en: 'Broken Heart Cluster' },
  NGC2301: { ko: '큰새 성단', en: 'Great Bird Cluster' },
  NGC2683: { ko: 'UFO 은하', en: 'UFO Galaxy' },
  NGC2841: { ko: '호랑이눈 은하', en: "Tiger's Eye Galaxy" },
  NGC3293: { ko: '보석 성단', en: 'Gem Cluster' },
  NGC3521: { ko: '거품 은하', en: 'Bubble Galaxy' },
  NGC3628: { ko: '햄버거 은하', en: 'Hamburger Galaxy' },
  NGC3918: { ko: '푸른 행성상성운', en: 'Blue Planetary' },
  NGC4438: { ko: '눈 은하', en: 'The Eyes Galaxies' },
  NGC4490: { ko: '누에고치 은하', en: 'Cocoon Galaxy' },
  NGC5907: { ko: '가시 은하', en: 'Splinter Galaxy' },
  NGC6210: { ko: '거북이 성운', en: 'Turtle Nebula' },
  NGC6369: { ko: '작은 유령 성운', en: 'Little Ghost Nebula' },
  NGC6572: { ko: '에메랄드 성운', en: 'Emerald Nebula' },
  NGC6633: { ko: '트위들덤 성단', en: 'Tweedledum Cluster' },
  NGC6781: { ko: '눈사람 성운', en: 'Snowglobe Nebula' },
  NGC6811: { ko: '구멍 성단', en: 'Hole in a Cluster' },
  NGC6818: { ko: '작은 보석 성운', en: 'Little Gem Nebula' },
  NGC6819: { ko: '여우머리 성단', en: 'Foxhead Cluster' },
  NGC6905: { ko: '푸른 섬광 성운', en: 'Blue Flash Nebula' },
  NGC7008: { ko: '태아 성운', en: 'Fetus Nebula' },
  NGC7380: { ko: '마법사 성운', en: 'Wizard Nebula' },
  NGC7789: { ko: '캐롤라인의 장미 성단', en: "Caroline's Rose" },
  IC418: { ko: '스피로그래프 성운', en: 'Spirograph Nebula' },
  IC443: { ko: '해파리 성운', en: 'Jellyfish Nebula' },
  IC4592: { ko: '푸른 말머리 성운', en: 'Blue Horsehead Nebula' },
  IC4604: { ko: '뱀주인자리 로 성운', en: 'Rho Ophiuchi Cloud' },
  IC4665: { ko: '여름 벌집 성단', en: 'Summer Beehive Cluster' },
  IC4756: { ko: '그라프 성단', en: "Graff's Cluster" },
};

export function isKnownNgcIcId(id: string, altId?: string): boolean {
  const k1 = normalizeKey(id);
  if (k1 && KNOWN_NGC_IC_KEY_SET.has(k1)) return true;
  if (altId) {
    const k2 = normalizeKey(altId);
    if (k2 && KNOWN_NGC_IC_KEY_SET.has(k2)) return true;
  }
  return false;
}

export function enrichKnownNgcIcDso(dso: DeepSkyObject): DeepSkyObject {
  if (dso.koName && dso.name) return dso;
  const k1 = normalizeKey(dso.id);
  const k2 = dso.altId ? normalizeKey(dso.altId) : '';
  const fb = KNOWN_NGC_IC_FALLBACK_NAMES[k1] ?? (k2 ? KNOWN_NGC_IC_FALLBACK_NAMES[k2] : undefined);
  if (!fb) return dso;
  const nextKo = dso.koName || fb.ko;
  const nextEn = dso.name || fb.en;
  if (nextKo === dso.koName && nextEn === dso.name) return dso;
  return {
    ...dso,
    ...(nextKo ? { koName: nextKo } : {}),
    ...(nextEn ? { name: nextEn } : {}),
  };
}
