/**
 * International Shipping Module for EL HUYAAM
 * Based on the official EMS Champion Post Algeria (Grille 2026 TTC).
 */

export type EmsZoneNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7;
export type EmsZoneName = "ZONE_1" | "ZONE_2" | "ZONE_3" | "ZONE_4" | "ZONE_5" | "ZONE_6" | "ZONE_7";

export interface CalculateShippingParams {
  /** Pays de destination (ex: France, Canada, UAE, etc.) */
  country: string;
  /** Poids réel du colis en KG */
  weight: number;
  /** Devise souhaitée (ex: EUR, USD, GBP, DZD) - par défaut "EUR" */
  targetCurrency?: string;
  /** Taux de change (ex: 1 EUR = 270 DZD). Si omis, 270 par défaut pour EUR */
  exchangeRate?: number;
}

export interface CalculateShippingResult {
  /** Pays de destination sélectionné */
  country: string;
  /** Zone EMS attribuée (1 à 7) */
  zone: EmsZoneNumber;
  /** Nom formaté de la zone (ZONE_1 à ZONE_7) */
  zoneName: EmsZoneName;
  /** Poids brut saisi en KG */
  rawWeight: number;
  /** Poids facturé selon le palier EMS en KG (0.25, 0.5, puis 1 à 43) */
  billedWeight: number;
  /** Prix exact de la livraison en DZD TTC */
  priceDZD: number;
  /** Devise cible */
  targetCurrency: string;
  /** Taux de change appliqué (1 Devise = X DZD) */
  exchangeRate: number;
  /** Montant final converti arrondi à 2 décimales */
  finalPrice: number;
}

export interface EmisRateRow {
  weightKg: number;
  ratesDzd: {
    zone1: number;
    zone2: number;
    zone3: number;
    zone4: number;
    zone5: number;
    zone6: number;
    zone7: number;
  };
}

// ─── Taux de change par défaut ────────────────────────────────────────────────
// Taux Square standard par défaut : 1 EUR = 270 DZD
export const DEFAULT_EUR_EXCHANGE_RATE = 270.0;

// ─── Paliers de poids EMS (2026) ─────────────────────────────────────────────
export const EMS_WEIGHT_BRACKETS: number[] = [
  0.25, 0.5, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10,
  11, 12, 13, 14, 15, 16, 17, 18, 19, 20,
  21, 22, 23, 24, 25, 26, 27, 28, 29, 30,
  31, 32, 33, 34, 35, 36, 37, 38, 39, 40,
  41, 42, 43
];

// ─── Grille Tarifaire Complète EMS 2026 (en DZD TTC) ──────────────────────────
// Format : "POIDS_KG": [ZONE_1, ZONE_2, ZONE_3, ZONE_4, ZONE_5, ZONE_6, ZONE_7]
export const EMS_TARIFF_GRID_2026: Record<string, [number, number, number, number, number, number, number]> = {
  "0.25": [4242.00, 4545.00, 5050.00, 5555.00, 6060.00, 6262.00, 7070.00],
  "0.5":  [5050.00, 5757.00, 6262.00, 6767.00, 7373.00, 7575.00, 8383.00],
  "1":    [5454.00, 6262.00, 6666.00, 7171.00, 7777.00, 8080.00, 8989.00],
  "2":    [5757.00, 6565.00, 7070.00, 7575.00, 8181.00, 8686.00, 9797.00],
  "3":    [6464.00, 7272.00, 7676.00, 8282.00, 8787.00, 9696.00, 11211.00],
  "4":    [7070.00, 7878.00, 8282.00, 8888.00, 9393.00, 10504.00, 12221.00],
  "5":    [7878.00, 8888.00, 9292.00, 9999.00, 10706.00, 11514.00, 13332.00],
  "6":    [8484.00, 9494.00, 9999.00, 10605.00, 11413.00, 12625.00, 14443.00],
  "7":    [9191.00, 10201.00, 10605.00, 11312.00, 12019.00, 13736.00, 15554.00],
  "8":    [9797.00, 10807.00, 11312.00, 11918.00, 12726.00, 14847.00, 16665.00],
  "9":    [10504.00, 11514.00, 11918.00, 12625.00, 13938.00, 15958.00, 17776.00],
  "10":   [11514.00, 12524.00, 13130.00, 13736.00, 14746.00, 17069.00, 18887.00],
  "11":   [12221.00, 13130.00, 14039.00, 14645.00, 16059.00, 18180.00, 19998.00],
  "12":   [12827.00, 13837.00, 14948.00, 15554.00, 16968.00, 19291.00, 21109.00],
  "13":   [13534.00, 14544.00, 15857.00, 16362.00, 17877.00, 20402.00, 22220.00],
  "14":   [14140.00, 15150.00, 16766.00, 17271.00, 18685.00, 21513.00, 23331.00],
  "15":   [14847.00, 16059.00, 17877.00, 18382.00, 20301.00, 22624.00, 24442.00],
  "16":   [15554.00, 16766.00, 18685.00, 19291.00, 21210.00, 23735.00, 25553.00],
  "17":   [16160.00, 17372.00, 19594.00, 20200.00, 22018.00, 24846.00, 26664.00],
  "18":   [16867.00, 18079.00, 20503.00, 21109.00, 22927.00, 25957.00, 27775.00],
  "19":   [17473.00, 18685.00, 21412.00, 21917.00, 23836.00, 27068.00, 28886.00],
  "20":   [18483.00, 19594.00, 22523.00, 22624.00, 25957.00, 28280.00, 30098.00],
  "21":   [19190.00, 20200.00, 23432.00, 23533.00, 27068.00, 29593.00, 31411.00],
  "22":   [19796.00, 20907.00, 24240.00, 24442.00, 28179.00, 30906.00, 32724.00],
  "23":   [20503.00, 21513.00, 25149.00, 25250.00, 29290.00, 32320.00, 34037.00],
  "24":   [21210.00, 22220.00, 26058.00, 26159.00, 30401.00, 33633.00, 35350.00],
  "25":   [21816.00, 23028.00, 27068.00, 27977.00, 31512.00, 35047.00, 36764.00],
  "26":   [22523.00, 23634.00, 27977.00, 29088.00, 34340.00, 36360.00, 38077.00],
  "27":   [23129.00, 24341.00, 28886.00, 30199.00, 35451.00, 37673.00, 39491.00],
  "28":   [23836.00, 25048.00, 29795.00, 31310.00, 36562.00, 38986.00, 40804.00],
  "29":   [24543.00, 25654.00, 30704.00, 32421.00, 37673.00, 40299.00, 42117.00],
  "30":   [25553.00, 26765.00, 32017.00, 34138.00, 39491.00, 42218.00, 44137.00],
  "31":   [26159.00, 27573.00, 32926.00, 35249.00, 40703.00, 43430.00, 45450.00],
  "32":   [26866.00, 28381.00, 33734.00, 36360.00, 41915.00, 44642.00, 46763.00],
  "33":   [27472.00, 29088.00, 34643.00, 37471.00, 43127.00, 45854.00, 48076.00],
  "34":   [28179.00, 29896.00, 35552.00, 38582.00, 44339.00, 47066.00, 49490.00],
  "35":   [28886.00, 30704.00, 36461.00, 39693.00, 45551.00, 48379.00, 50803.00],
  "36":   [29492.00, 31411.00, 37370.00, 40804.00, 46763.00, 49591.00, 52116.00],
  "37":   [30199.00, 32219.00, 38178.00, 41915.00, 47975.00, 50803.00, 53429.00],
  "38":   [30805.00, 33027.00, 39087.00, 43026.00, 49187.00, 52015.00, 54742.00],
  "39":   [31512.00, 33734.00, 39996.00, 44137.00, 50399.00, 53227.00, 56156.00],
  "40":   [32219.00, 34542.00, 40905.00, 45248.00, 51712.00, 54439.00, 57469.00],
  "41":   [32825.00, 35350.00, 41814.00, 46359.00, 52924.00, 55651.00, 58782.00],
  "42":   [33532.00, 36158.00, 42622.00, 47470.00, 54136.00, 56863.00, 60095.00],
  "43":   [34239.00, 36966.00, 43430.00, 48581.00, 55348.00, 58075.00, 61408.00]
};

// ─── Format Array pour compatibilité antérieure ───────────────────────────────
export const EMS_INTERNATIONAL_RATES: EmisRateRow[] = EMS_WEIGHT_BRACKETS.map((w) => {
  const row = EMS_TARIFF_GRID_2026[String(w)];
  return {
    weightKg: w,
    ratesDzd: {
      zone1: row[0],
      zone2: row[1],
      zone3: row[2],
      zone4: row[3],
      zone5: row[4],
      zone6: row[5],
      zone7: row[6],
    },
  };
});

// ─── Liste structurée des Pays par Zone (1 à 7) ───────────────────────────────
export const EMS_ZONES_COUNTRIES_MAP: Record<EmsZoneName, string[]> = {
  ZONE_1: ["Mauritanie", "Tunisie"],
  ZONE_2: ["Allemagne", "Belgique", "Egypte", "Espagne", "France", "Palestine", "Maroc", "Syrie"],
  ZONE_3: ["Italie", "Luxemburg", "Pay Bas", "Portugal", "Angleterre", "Suisse", "Turquie"],
  ZONE_4: [
    "Arabie Saoudite", "Autriche", "Bahrain", "Bielarussie", "Bulgarie", "Canada",
    "Croatie", "Czech Republic", "Danemark", "Emirats Arabes", "Andore", "Finland",
    "Grece", "Irland", "Irland du nord", "Jordanie", "Koweit", "Liban", "Mali",
    "Malte", "Niger", "Norverge", "Oman", "Pologne", "Qatar", "Roumanie", "Suede", "Ecosse"
  ],
  ZONE_5: [
    "Chine", "Afghanistan", "Albanie", "Armenie", "Azerbaidjan", "Bosnie", "Chypre",
    "Coree du Sud", "Djibouti", "Estonie", "Georgie", "Gibal Tarek (Gibraltar)",
    "Hong Kong", "Hongrie", "Iraq", "Island", "Jersey", "Pays de galle", "Kosovo",
    "USA", "Kazakhstan", "Kyrgyzstan", "Littonie (Lettonie)", "Lituanie", "Lybie",
    "Macedonie", "Moldavie", "Montenegro", "Nigeria", "Russie", "Serbie", "Slovaquie",
    "Slovenie", "Soudan", "Sud Sudan", "Ukraine", "Yemen"
  ],
  ZONE_6: [
    "Afrique du Sud", "Argetine (Argentine)", "Brezil (Brésil)", "Burkina Faso",
    "Cameroun", "Cote D'ivoire", "Cuba", "Ghana", "Guinee Bissau", "Guinee equatorial",
    "Inde", "Indonesie", "Japon", "Kenya", "Malisie (Malaisie)", "Mexique",
    "Senegal", "Singapour", "Venezuela", "Guinee conakry", "Brunei", "Daressalem"
  ],
  ZONE_7: [
    "Angola", "Australie", "Bahamas", "Bangladesh", "Barbados", "Benin", "Bolivia",
    "Botswana", "Burundi", "Cambodie", "Canaries", "Cap vert", "Cayman islands",
    "Centre Afrique", "Chili", "Colombie", "Comores", "Congo Demo", "Congo Rep",
    "Costa Rica", "Dominicaine", "Equateur", "Erytherie", "Ethiopie", "Fiji",
    "Gabon", "Gambie", "Grenade", "Guadeloupe", "Guatemala", "Guyane Francaise",
    "Haiti", "Honduras", "Iran", "Jamaique", "Lesoto", "Liberia", "Macao",
    "Madagascar", "Malawi", "Maldive", "Martinique", "Ile Maurice", "Mongolie",
    "Mozambique", "Namibie", "Nepal", "Nicaragua", "Nouvelle Calidonie",
    "Nouvelle Zelande", "Ouganda", "Ozbekistan", "Saint-martin", "Pakistan",
    "Panama", "Paraguay", "Perou", "Philippine", "Porto Rico", "Rwanda",
    "Salvador", "Seychelle", "Sierra Leone", "Somalie", "Sirilanka", "Suriname",
    "Swaziland", "Tahiti", "Taiwan", "Tajikistan", "Tanzanie", "Tchad",
    "Thailande", "Togo", "Turkmanistan", "Uruguay", "Uzbekistan", "Vietnam",
    "Zambie", "Zimbabwe"
  ],
};

// ─── Normalisation des noms de pays (insensible à la casse et aux accents) ─────
export function normalizeCountryName(name?: string | null): string {
  if (!name) return "";
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Enlève les accents
    .replace(/[^a-z0-9]/g, " ")     // Remplace la ponctuation par des espaces
    .replace(/\s+/g, " ")          // Réduit les espaces multiples
    .trim();
}

// ─── Mapping exhaustif Pays -> Zone ───────────────────────────────────────────
export const EMS_COUNTRY_ZONES: Record<string, EmsZoneNumber> = {
  // ── ZONE 1 ───────────────────────────────────────────
  "mauritanie": 1,
  "mauritania": 1,
  "tunisie": 1,
  "tunisia": 1,

  // ── ZONE 2 ───────────────────────────────────────────
  "allemagne": 2,
  "germany": 2,
  "deutschland": 2,
  "belgique": 2,
  "belgium": 2,
  "egypte": 2,
  "égypte": 2,
  "egypt": 2,
  "espagne": 2,
  "spain": 2,
  "españa": 2,
  "france": 2,
  "palestine": 2,
  "maroc": 2,
  "morocco": 2,
  "syrie": 2,
  "syria": 2,

  // ── ZONE 3 ───────────────────────────────────────────
  "italie": 3,
  "italy": 3,
  "italia": 3,
  "luxemburg": 3,
  "luxembourg": 3,
  "pay bas": 3,
  "pays bas": 3,
  "pays-bas": 3,
  "netherlands": 3,
  "holland": 3,
  "portugal": 3,
  "angleterre": 3,
  "england": 3,
  "royaume-uni": 3,
  "royaume uni": 3,
  "united kingdom": 3,
  "uk": 3,
  "great britain": 3,
  "suisse": 3,
  "switzerland": 3,
  "schweiz": 3,
  "turquie": 3,
  "turkey": 3,
  "türkiye": 3,

  // ── ZONE 4 ───────────────────────────────────────────
  "arabie saoudite": 4,
  "saudi arabia": 4,
  "ksa": 4,
  "autriche": 4,
  "austria": 4,
  "bahrain": 4,
  "bahrein": 4,
  "bahreïn": 4,
  "bielarussie": 4,
  "biélorussie": 4,
  "belarus": 4,
  "bulgarie": 4,
  "bulgaria": 4,
  "canada": 4,
  "croatie": 4,
  "croatia": 4,
  "czech republic": 4,
  "tchéquie": 4,
  "tchequie": 4,
  "republique tcheque": 4,
  "danemark": 4,
  "denmark": 4,
  "emirats arabes": 4,
  "emirats arabes unis": 4,
  "émirats arabes unis": 4,
  "united arab emirates": 4,
  "uae": 4,
  "dubai": 4,
  "dubaï": 4,
  "abu dhabi": 4,
  "andore": 4,
  "andorre": 4,
  "andorra": 4,
  "finland": 4,
  "finlande": 4,
  "grece": 4,
  "grèce": 4,
  "greece": 4,
  "irland": 4,
  "irlande": 4,
  "ireland": 4,
  "irland du nord": 4,
  "irlande du nord": 4,
  "northern ireland": 4,
  "jordanie": 4,
  "jordan": 4,
  "koweit": 4,
  "koweït": 4,
  "kuwait": 4,
  "liban": 4,
  "lebanon": 4,
  "mali": 4,
  "malte": 4,
  "malta": 4,
  "niger": 4,
  "norverge": 4,
  "norvege": 4,
  "norvège": 4,
  "norway": 4,
  "oman": 4,
  "pologne": 4,
  "poland": 4,
  "qatar": 4,
  "roumanie": 4,
  "romania": 4,
  "suede": 4,
  "suède": 4,
  "sweden": 4,
  "ecosse": 4,
  "écosse": 4,
  "scotland": 4,

  // ── ZONE 5 ───────────────────────────────────────────
  "chine": 5,
  "china": 5,
  "afghanistan": 5,
  "albanie": 5,
  "albania": 5,
  "armenie": 5,
  "arménie": 5,
  "armenia": 5,
  "azerbaidjan": 5,
  "azerbaïdjan": 5,
  "azerbaijan": 5,
  "bosnie": 5,
  "bosnie-herzégovine": 5,
  "bosnie herzegovine": 5,
  "bosnia": 5,
  "chypre": 5,
  "cyprus": 5,
  "coree du sud": 5,
  "corée du sud": 5,
  "south korea": 5,
  "djibouti": 5,
  "estonie": 5,
  "estonia": 5,
  "georgie": 5,
  "géorgie": 5,
  "georgia": 5,
  "gibal tarek": 5,
  "gibraltar": 5,
  "hong kong": 5,
  "hongrie": 5,
  "hungary": 5,
  "iraq": 5,
  "irak": 5,
  "island": 5,
  "islande": 5,
  "iceland": 5,
  "jersey": 5,
  "pays de galle": 5,
  "pays de galles": 5,
  "wales": 5,
  "kosovo": 5,
  "usa": 5,
  "états-unis": 5,
  "etats-unis": 5,
  "etats unis": 5,
  "united states": 5,
  "united states of america": 5,
  "kazakhstan": 5,
  "kyrgyzstan": 5,
  "kirghizistan": 5,
  "littonie": 5,
  "lettonie": 5,
  "latvia": 5,
  "lituanie": 5,
  "lithuania": 5,
  "lybie": 5,
  "libye": 5,
  "libya": 5,
  "macedonie": 5,
  "macédoine": 5,
  "macédoine du nord": 5,
  "north macedonia": 5,
  "moldavie": 5,
  "moldova": 5,
  "montenegro": 5,
  "monténégro": 5,
  "nigeria": 5,
  "russie": 5,
  "russia": 5,
  "serbie": 5,
  "serbia": 5,
  "slovaquie": 5,
  "slovakia": 5,
  "slovenie": 5,
  "slovénie": 5,
  "slovenia": 5,
  "soudan": 5,
  "sudan": 5,
  "sud sudan": 5,
  "soudan du sud": 5,
  "south sudan": 5,
  "ukraine": 5,
  "yemen": 5,
  "yémen": 5,

  // ── ZONE 6 ───────────────────────────────────────────
  "afrique du sud": 6,
  "south africa": 6,
  "argetine": 6,
  "argentine": 6,
  "argentina": 6,
  "brezil": 6,
  "bresil": 6,
  "brésil": 6,
  "brazil": 6,
  "burkina faso": 6,
  "cameroun": 6,
  "cameroon": 6,
  "cote d'ivoire": 6,
  "côte d'ivoire": 6,
  "cote d ivoire": 6,
  "ivory coast": 6,
  "cuba": 6,
  "ghana": 6,
  "guinee bissau": 6,
  "guinée-bissau": 6,
  "guinea-bissau": 6,
  "guinee equatorial": 6,
  "guinee equatoriale": 6,
  "guinée équatoriale": 6,
  "equatorial guinea": 6,
  "inde": 6,
  "india": 6,
  "indonesie": 6,
  "indonésie": 6,
  "indonesia": 6,
  "japon": 6,
  "japan": 6,
  "kenya": 6,
  "malisie": 6,
  "malaisie": 6,
  "malaysia": 6,
  "mexique": 6,
  "mexico": 6,
  "senegal": 6,
  "sénégal": 6,
  "singapour": 6,
  "singapore": 6,
  "venezuela": 6,
  "guinee conakry": 6,
  "guinee": 6,
  "guinée": 6,
  "guinea": 6,
  "brunei": 6,
  "daressalem": 6,
  "dar es salaam": 6,

  // ── ZONE 7 ───────────────────────────────────────────
  "angola": 7,
  "australie": 7,
  "australia": 7,
  "bahamas": 7,
  "bangladesh": 7,
  "barbados": 7,
  "barbade": 7,
  "benin": 7,
  "bénin": 7,
  "bolivia": 7,
  "bolivie": 7,
  "botswana": 7,
  "burundi": 7,
  "cambodie": 7,
  "cambodge": 7,
  "cambodia": 7,
  "canaries": 7,
  "iles canaries": 7,
  "canary islands": 7,
  "cap vert": 7,
  "cap-vert": 7,
  "cape verde": 7,
  "cayman islands": 7,
  "iles caimans": 7,
  "centre afrique": 7,
  "république centrafricaine": 7,
  "republique centrafricaine": 7,
  "central african republic": 7,
  "chili": 7,
  "chile": 7,
  "colombie": 7,
  "colombia": 7,
  "comores": 7,
  "comoros": 7,
  "congo demo": 7,
  "congo (kinshasa)": 7,
  "dr congo": 7,
  "congo rep": 7,
  "congo (brazzaville)": 7,
  "costa rica": 7,
  "dominicaine": 7,
  "république dominicaine": 7,
  "republique dominicaine": 7,
  "dominican republic": 7,
  "equateur": 7,
  "équateur": 7,
  "ecuador": 7,
  "erytherie": 7,
  "érythrée": 7,
  "eritrea": 7,
  "ethiopie": 7,
  "éthiopie": 7,
  "ethiopia": 7,
  "fiji": 7,
  "fidji": 7,
  "gabon": 7,
  "gambie": 7,
  "gambia": 7,
  "grenade": 7,
  "grenada": 7,
  "guadeloupe": 7,
  "guatemala": 7,
  "guyane francaise": 7,
  "guyane française": 7,
  "french guiana": 7,
  "haiti": 7,
  "haïti": 7,
  "honduras": 7,
  "iran": 7,
  "jamaique": 7,
  "jamaïque": 7,
  "jamaica": 7,
  "lesoto": 7,
  "lesotho": 7,
  "liberia": 7,
  "macao": 7,
  "madagascar": 7,
  "malawi": 7,
  "maldive": 7,
  "maldives": 7,
  "martinique": 7,
  "ile maurice": 7,
  "maurice": 7,
  "mauritius": 7,
  "mongolie": 7,
  "mongolia": 7,
  "mozambique": 7,
  "namibie": 7,
  "namibia": 7,
  "nepal": 7,
  "népal": 7,
  "nicaragua": 7,
  "nouvelle calidonie": 7,
  "nouvelle-calédonie": 7,
  "new caledonia": 7,
  "nouvelle zelande": 7,
  "nouvelle-zélande": 7,
  "new zealand": 7,
  "ouganda": 7,
  "uganda": 7,
  "ozbekistan": 7,
  "uzbekistan": 7,
  "ouzbékistan": 7,
  "saint-martin": 7,
  "saint martin": 7,
  "pakistan": 7,
  "panama": 7,
  "paraguay": 7,
  "perou": 7,
  "pérou": 7,
  "peru": 7,
  "philippine": 7,
  "philippines": 7,
  "porto rico": 7,
  "puerto rico": 7,
  "rwanda": 7,
  "salvador": 7,
  "el salvador": 7,
  "seychelle": 7,
  "seychelles": 7,
  "sierra leone": 7,
  "somalie": 7,
  "somalia": 7,
  "sirilanka": 7,
  "sri lanka": 7,
  "suriname": 7,
  "swaziland": 7,
  "eswatini": 7,
  "tahiti": 7,
  "polynésie française": 7,
  "taiwan": 7,
  "tajikistan": 7,
  "tadjikistan": 7,
  "tanzanie": 7,
  "tanzania": 7,
  "tchad": 7,
  "chad": 7,
  "thailande": 7,
  "thaïlande": 7,
  "thailand": 7,
  "togo": 7,
  "turkmanistan": 7,
  "turkménistan": 7,
  "turkmenistan": 7,
  "uruguay": 7,
  "vietnam": 7,
  "zambie": 7,
  "zambia": 7,
  "zimbabwe": 7,
};

// ─── Index de recherche normalisé ─────────────────────────────────────────────
const NORMALIZED_COUNTRY_ZONES: Record<string, EmsZoneNumber> = {};
for (const [key, zone] of Object.entries(EMS_COUNTRY_ZONES)) {
  NORMALIZED_COUNTRY_ZONES[normalizeCountryName(key)] = zone;
}

/**
 * Résolution de la Zone EMS (1 à 7) pour un pays donné.
 * Insensible à la casse, aux accents et aux tirets/parenthèses.
 */
export function getCountryZone(countryName?: string | null): EmsZoneNumber | null {
  if (!countryName) return null;
  const raw = countryName.trim().toLowerCase();
  if (EMS_COUNTRY_ZONES[raw]) {
    return EMS_COUNTRY_ZONES[raw];
  }
  const normalized = normalizeCountryName(countryName);
  if (NORMALIZED_COUNTRY_ZONES[normalized]) {
    return NORMALIZED_COUNTRY_ZONES[normalized];
  }
  // Recherche partielle par mot-clé si nom composé
  for (const [key, zone] of Object.entries(NORMALIZED_COUNTRY_ZONES)) {
    if (normalized.includes(key) || key.includes(normalized)) {
      return zone;
    }
  }
  return null;
}

/**
 * Résolution du Palier de Poids EMS (arrondi systématique au palier supérieur).
 * Paliers : 0.25, 0.5, puis 1, 2, ..., 43 kg.
 */
export function resolveWeightBracket(weightKg: number): number {
  if (!weightKg || weightKg <= 0.25) return 0.25;
  if (weightKg <= 0.5) return 0.5;
  const ceilInt = Math.ceil(weightKg);
  if (ceilInt <= 43) return ceilInt;
  return 43; // Plafond maximal de la grille EMS (43 kg)
}

/**
 * Convertit un montant DZD dans la devise cible (ex: EUR).
 * Formule : montant_devise = Number((tarif_dzd / taux_de_change).toFixed(2))
 */
export function convertDzdToCurrency(
  dzdAmount: number,
  exchangeRate: number = DEFAULT_EUR_EXCHANGE_RATE,
  targetCurrency: string = "EUR"
): number {
  if (!dzdAmount || dzdAmount <= 0) return 0;
  if (targetCurrency.toUpperCase() === "DZD" || exchangeRate === 1) {
    return dzdAmount;
  }
  const rate = exchangeRate > 0 ? exchangeRate : DEFAULT_EUR_EXCHANGE_RATE;
  return Number((dzdAmount / rate).toFixed(2));
}

/**
 * Rétrocompatibilité : conversion DZD vers EUR
 */
export function convertDzdToEur(
  dzdAmount: number,
  exchangeRate: number = DEFAULT_EUR_EXCHANGE_RATE
): number {
  return convertDzdToCurrency(dzdAmount, exchangeRate, "EUR");
}

/**
 * Calcul complet des frais de livraison internationale EMS Champion Post Algeria (Grille 2026 TTC).
 * 
 * Étapes :
 * 1. Résolution de la zone EMS du pays.
 * 2. Résolution du palier de poids avec arrondi supérieur (0.25, 0.5, 1..43 kg).
 * 3. Récupération du tarif exact en DZD TTC.
 * 4. Conversion dans la devise cible.
 * 
 * @returns Objet complet contenant le pays, la zone, le palier, le prix en DZD, la devise et le prix final.
 */
export function calculateInternationalShipping(params: CalculateShippingParams): CalculateShippingResult {
  const {
    country,
    weight,
    targetCurrency = "EUR",
    exchangeRate = targetCurrency.toUpperCase() === "DZD" ? 1 : DEFAULT_EUR_EXCHANGE_RATE,
  } = params;

  if (typeof weight !== "number" || isNaN(weight) || weight <= 0) {
    throw new Error(`Poids de colis invalide : ${weight} kg`);
  }

  const zone = getCountryZone(country);
  if (!zone) {
    throw new Error(`Le pays de destination "${country}" n'est pas reconnu ou non desservi par le réseau EMS.`);
  }

  const billedWeight = resolveWeightBracket(weight);
  const rateRow = EMS_TARIFF_GRID_2026[String(billedWeight)];
  if (!rateRow) {
    throw new Error(`Aucun tarif disponible pour le palier de poids ${billedWeight} kg`);
  }

  const priceDZD = rateRow[zone - 1];
  const rate = exchangeRate > 0 ? exchangeRate : 1;
  const finalPrice = targetCurrency.toUpperCase() === "DZD" || rate === 1
    ? priceDZD
    : Number((priceDZD / rate).toFixed(2));

  return {
    country,
    zone,
    zoneName: `ZONE_${zone}` as EmsZoneName,
    rawWeight: weight,
    billedWeight,
    priceDZD,
    targetCurrency: targetCurrency.toUpperCase(),
    exchangeRate: rate,
    finalPrice,
  };
}

/**
 * Rétrocompatibilité : Retourne le montant en DZD pour une zone/pays et un poids.
 */
export function getInternationalShippingFeeDZD(
  zoneOrCountry: number | string,
  weightKg: number = 1.0
): number {
  let zone: EmsZoneNumber | null = null;
  if (typeof zoneOrCountry === "number") {
    zone = zoneOrCountry >= 1 && zoneOrCountry <= 7 ? (zoneOrCountry as EmsZoneNumber) : null;
  } else {
    zone = getCountryZone(zoneOrCountry);
  }

  if (!zone || zone < 1 || zone > 7) {
    zone = 5; // Zone par défaut si introuvable
  }

  const billedWeight = resolveWeightBracket(weightKg);
  const row = EMS_TARIFF_GRID_2026[String(billedWeight)];
  return row ? row[zone - 1] : 7777;
}

/**
 * Rétrocompatibilité : Retourne le montant en EUR pour une zone/pays et un poids.
 */
export function getInternationalShippingFeeEUR(
  zoneOrCountry: number | string,
  weightKg: number = 1.0,
  exchangeRate: number = DEFAULT_EUR_EXCHANGE_RATE
): number {
  const feeDzd = getInternationalShippingFeeDZD(zoneOrCountry, weightKg);
  return convertDzdToEur(feeDzd, exchangeRate);
}
