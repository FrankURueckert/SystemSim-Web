// SystemSim PWA Built-in Example Models & Bilingual Manual Data
(function (globalScope) {
  'use strict';
  const E = globalScope.SystemSimEngine || (typeof require !== 'undefined' ? require('./engine.js') : null);

  const RAW_TEMPLATES = [
    {
      id: 'builtin_logistic_growth',
      name: 'Logistisches Wachstum',
      description: 'S-Kurve mit verstärkendem Wachstum und Kapazitätsgrenze (Limits to Growth)',
      mdl: `{UTF-8}
Bestand= INTEG (
\tWachstumsrate,
\t\tAnfangsbestand)
\t~\tEinheiten [0,2000]
\t~\tAktueller Bestand (z. B. Marktvolumen oder Population)
\t|
Wachstumsrate=
\tBestand * Basiswachstum * (1 - Bestand / Kapazitaetsgrenze)
\t~\tEinheiten/Monat
\t~\tNetto-Wachstumsfluss mit logistischer Sättigung
\t|
Anfangsbestand=
\t10
\t~\tEinheiten [1,500,10]
\t~\tStartwert zu Beginn der Simulation
\t|
Basiswachstum=
\t0.18
\t~\t1/Monat [0.02,0.5,0.02]
\t~\tUngebremste intrinsische Wachstumsrate
\t|
Kapazitaetsgrenze=
\t1000
\t~\tEinheiten [200,2000,50]
\t~\tMaximale Tragfähigkeit des Systems
\t|
Auslastungsgrad=
\tBestand / Kapazitaetsgrenze * 100
\t~\t% [0,100]
\t~\tProzentuale Ausschöpfung der Kapazität
\t|
FINAL TIME = 60
\t~\tMonat ~ |
INITIAL TIME = 0
\t~\tMonat ~ |
TIME STEP = 0.25
\t~\tMonat ~ |
SAVEPER = TIME STEP
\t~\tMonat ~ |`
    },
    {
      id: 'builtin_sir_diffusion',
      name: 'SIR-Ausbreitungsmodell',
      description: 'Gekoppelte SIR-Dynamik mit Reproduktionszahl R0, Re und Flatten-the-Curve-Prognose',
      mdl: `{UTF-8}
Anfaellige= INTEG (-Infektionsrate, Gesamtpopulation - Erstinfizierte)
\t~\tPersonen [0,50000]
\t~\tAnfällige Gruppe (S)
\t|
Infizierte= INTEG (Infektionsrate - Genesungsrate, Erstinfizierte)
\t~\tPersonen [0,50000]
\t~\tAktiv betroffene Gruppe (I)
\t|
Genesene= INTEG (Genesungsrate, 0)
\t~\tPersonen [0,50000]
\t~\tGenesene / immune Gruppe (R)
\t|
Infektionsrate=
\tKontaktrate * Ansteckungswahrscheinlichkeit * Anfaellige * Infizierte / Gesamtpopulation
\t~\tPersonen/Tag ~ |
Genesungsrate=
\tInfizierte / Infektionsdauer
\t~\tPersonen/Tag ~ |
Gesamtpopulation= 10000
\t~\tPersonen [1000,50000,1000] ~ |
Erstinfizierte= 20
\t~\tPersonen [1,500,5] ~ |
Kontaktrate= 6
\t~\tKontakte/Tag [1,15,0.5] ~ |
Ansteckungswahrscheinlichkeit= 0.06
\t~\tDmnl [0.01,0.2,0.01] ~ |
Infektionsdauer= 7
\t~\tTag [2,21,1] ~ |
Basisreproduktionszahl R0=
\tKontaktrate * Ansteckungswahrscheinlichkeit * Infektionsdauer
\t~\tDmnl ~ |
Effektive Reproduktionszahl Re=
\tBasisreproduktionszahl R0 * (Anfaellige / Gesamtpopulation)
\t~\tDmnl ~ |
FINAL TIME = 120
\t~\tTag ~ |
INITIAL TIME = 0
\t~\tTag ~ |
TIME STEP = 0.25
\t~\tTag ~ |
SAVEPER = TIME STEP
\t~\tTag ~ |`
    },
    {
      id: 'builtin_inventory_delay',
      name: 'Lagersteuerung (Supply Chain)',
      description: 'Lieferketten-Oszillation mit STEP-Nachfragesprung, SMOOTH-Prognose und SMOOTH3-Lieferzeit',
      mdl: `{UTF-8}
Lagerbestand= INTEG (Wareneingang - Kundenabfluss, Ziellagerbestand)
\t~\tStueck [0,2000] ~ |
Wareneingang= SMOOTH3(Bestellrate, Lieferzeit)
\t~\tStueck/Woche ~ |
Kundenabfluss= MIN(Kundennachfrage, Lagerbestand / TIME STEP)
\t~\tStueck/Woche ~ |
Kundennachfrage= Basisnachfrage + STEP(Nachfragesprung, 15)
\t~\tStueck/Woche ~ |
Erwartete Nachfrage= SMOOTH(Kundennachfrage, Glaettungszeit)
\t~\tStueck/Woche ~ |
Bestellrate= MAX(0, Erwartete Nachfrage + (Ziellagerbestand - Lagerbestand) / Anpassungszeit)
\t~\tStueck/Woche ~ |
Basisnachfrage= 100
\t~\tStueck/Woche [50,250,10] ~ |
Nachfragesprung= 25
\t~\tStueck/Woche [-40,100,5] ~ |
Ziellagerbestand= 500
\t~\tStueck [100,1000,50] ~ |
Lieferzeit= 4
\t~\tWoche [1,12,0.5] ~ |
Anpassungszeit= 3
\t~\tWoche [1,10,0.5] ~ |
Glaettungszeit= 4
\t~\tWoche [1,12,0.5] ~ |
FINAL TIME = 80
\t~\tWoche ~ |
INITIAL TIME = 0
\t~\tWoche ~ |
TIME STEP = 0.25
\t~\tWoche ~ |
SAVEPER = TIME STEP
\t~\tWoche ~ |`
    },
    {
      id: 'builtin_reservoir_flood',
      name: 'Stausee & Hochwasser-Pufferung',
      description: 'Hydrologisches Speichermodell mit PULSE-Starkregen, Warnpegel-Schalter und Rückhaltebecken',
      mdl: `{UTF-8}
Speichervolumen= INTEG (Gesamtzufluss - Turbinenabfluss - Hochwasserentlastung, 40000)
\t~\tm3 [0,200000] ~ |
Rueckhaltevolumen= INTEG (Hochwasserentlastung - Beckenentleerung, 0)
\t~\tm3 [0,150000] ~ |
Gesamtzufluss= Grundzufluss + Starkregenereignis
\t~\tm3/Stunde ~ |
Starkregenereignis= PULSE(20, Regendauer) * Regenintensitaet
\t~\tm3/Stunde ~ |
Turbinenabfluss= MIN(Max Turbinenabfluss, Speichervolumen * 0.04)
\t~\tm3/Stunde ~ |
Hochwasserentlastung= IF THEN ELSE(Fuellstand > Warnpegel, MIN(Max Entlastung, (Fuellstand - Warnpegel) * Entlastungsfaktor), 0)
\t~\tm3/Stunde ~ |
Beckenentleerung= Rueckhaltevolumen * 0.05
\t~\tm3/Stunde ~ |
Fuellstand= Speichervolumen / Beckenflaeche
\t~\tm [0,10] ~ |
Grundzufluss= 1600
\t~\tm3/Stunde [500,4000,100] ~ |
Regenintensitaet= 6000
\t~\tm3/Stunde [0,12000,500] ~ |
Regendauer= 12
\t~\tStunde [2,36,2] ~ |
Beckenflaeche= 15000
\t~\tm2 [5000,40000,1000] ~ |
Warnpegel= 4.0
\t~\tm [2.0,6.0,0.2] ~ |
Max Turbinenabfluss= 2400
\t~\tm3/Stunde [1000,5000,200] ~ |
Max Entlastung= 4500
\t~\tm3/Stunde [0,8000,500] ~ |
Entlastungsfaktor= 3000
\t~\tm2/Stunde [500,6000,250] ~ |
FINAL TIME = 120
\t~\tStunde ~ |
INITIAL TIME = 0
\t~\tStunde ~ |
TIME STEP = 0.25
\t~\tStunde ~ |
SAVEPER = TIME STEP
\t~\tStunde ~ |`
    },
    {
      id: 'builtin_project_backlog',
      name: 'Projekt-Backlog & Team-Kapazität',
      description: 'Rückkopplung zwischen Arbeitsrückstand, Überlastung, Erschöpfung und Produktivität',
      mdl: `{UTF-8}
Offene Aufgaben= INTEG (Neue Aufgaben - Erledigte Aufgaben, 40)
\t~\tAufgaben [0,500] ~ |
Team Erschoepfung= INTEG (Ermuedungsrate - Erholungsrate, 0.1)
\t~\tDmnl [0,1] ~ |
Neue Aufgaben= Basis Auftragseingang + PULSE(10, 6) * Auftragsspitze
\t~\tAufgaben/Woche ~ |
Auslastung= MIN(2.0, Offene Aufgaben / MAX(1, Teamgroesse * Nennproduktivitaet * 2))
\t~\tDmnl [0,2] ~ |
Effektive Produktivitaet= Nennproduktivitaet * MAX(0.35, 1 - 0.65 * Team Erschoepfung)
\t~\tAufgaben/(Person*Woche) ~ |
Erledigte Aufgaben= MIN(Offene Aufgaben / TIME STEP, Teamgroesse * Effektive Produktivitaet * MIN(1.3, Auslastung))
\t~\tAufgaben/Woche ~ |
Ermuedungsrate= MAX(0, Auslastung - 0.85) * 0.22 * (1 - Team Erschoepfung)
\t~\t1/Woche ~ |
Erholungsrate= IF THEN ELSE(Auslastung < 0.9, Team Erschoepfung * 0.18, Team Erschoepfung * 0.04)
\t~\t1/Woche ~ |
Teamgroesse= 6
\t~\tPersonen [2,16,1] ~ |
Nennproduktivitaet= 4.0
\t~\tAufgaben/(Person*Woche) [1,8,0.5] ~ |
Basis Auftragseingang= 18
\t~\tAufgaben/Woche [5,40,1] ~ |
Auftragsspitze= 22
\t~\tAufgaben/Woche [0,60,2] ~ |
FINAL TIME = 52
\t~\tWoche ~ |
INITIAL TIME = 0
\t~\tWoche ~ |
TIME STEP = 0.25
\t~\tWoche ~ |
SAVEPER = TIME STEP
\t~\tWoche ~ |`
    }
  ];

  function buildBuiltInTemplates() {
    return RAW_TEMPLATES.map((t) => {
      const m = E.parseVensimMdl(t.mdl, t.name, t.id);
      m.description = t.description;
      m.isBuiltIn = true;
      return m;
    });
  }

  function createStarterModel(name) {
    const mdl = `{UTF-8}
Bestand= INTEG (Zufluss - Abfluss, 100)
\t~\tEinheiten [0,1000] ~ |
Zufluss= Zuwachsrate * Bestand
\t~\tEinheiten/Zeit ~ |
Abfluss= Abbaurate * Bestand
\t~\tEinheiten/Zeit ~ |
Zuwachsrate= 0.08
\t~\t1/Zeit [0,0.5,0.01] ~ |
Abbaurate= 0.05
\t~\t1/Zeit [0,0.5,0.01] ~ |
FINAL TIME = 50
\t~\tZeit ~ |
INITIAL TIME = 0
\t~\tZeit ~ |
TIME STEP = 0.25
\t~\tZeit ~ |
SAVEPER = TIME STEP
\t~\tZeit ~ |`;
    const m = E.parseVensimMdl(mdl, name || 'Neues Modell');
    m.description = 'Eigenes System-Dynamics-Modell';
    m.isBuiltIn = false;
    return m;
  }

  const EXAMPLE_GUIDES = [
    {
      id: 'builtin_logistic_growth',
      titleDe: '1. Logistisches Wachstum & Kapazitätsgrenze',
      titleEn: '1. Logistic Growth & Carrying Capacity',
      tagDe: 'S-Kurve • Grenzen des Wachstums',
      tagEn: 'S-Curve • Limits to Growth',
      descDe: 'Zusammenspiel aus verstärkendem Wachstum (R) und ausgleichender Kapazitätsgrenze (B). Experiment: Basiswachstum auf 0.36 verdoppeln vs. Kapazitaetsgrenze auf 1600 anheben.',
      descEn: 'Reinforcing growth (R) balanced by carrying capacity (B). Experiment: double Basiswachstum to 0.36 vs. raising Kapazitaetsgrenze to 1600.'
    },
    {
      id: 'builtin_sir_diffusion',
      titleDe: '2. SIR-Ausbreitungsmodell',
      titleEn: '2. SIR Diffusion & Epidemic Model',
      tagDe: '3 Bestände • Schwellenwert R0',
      tagEn: '3 Stocks • R0 Threshold',
      descDe: 'Klassische SIR-Dynamik mit Basisreproduktionszahl R0 und effektivem Re. Experiment: Kontaktrate von 6 auf 3.5 senken (Flatten the Curve) oder auf 2.0 (R0 < 1).',
      descEn: 'Classic SIR dynamics with R0 and Re. Experiment: lower Kontaktrate from 6 to 3.5 (flatten the curve) or 2.0 (R0 < 1).'
    },
    {
      id: 'builtin_inventory_delay',
      titleDe: '3. Lagersteuerung (Supply Chain)',
      titleEn: '3. Inventory Control (Supply Chain)',
      tagDe: 'STEP • SMOOTH • SMOOTH3 Oszillation',
      tagEn: 'STEP • SMOOTH • SMOOTH3 Oscillation',
      descDe: 'Zeigt Nachfragesprung ab Woche 15 und Lieferzeit-Oszillationen. Experiment: Anpassungszeit auf 1 Woche verkürzen verstärkt die Schwingung drastisch!',
      descEn: 'Demand step shock at week 15 with 3rd-order shipping delay. Experiment: shortening Anpassungszeit to 1 week amplifies oscillations!'
    },
    {
      id: 'builtin_reservoir_flood',
      titleDe: '4. Stausee & Hochwasser-Pufferung',
      titleEn: '4. Reservoir & Flood Buffering',
      tagDe: 'PULSE • IF THEN ELSE • Rückhaltebecken',
      tagEn: 'PULSE • IF THEN ELSE • Retention Basin',
      descDe: 'Starkregen-Impuls ab Stunde 20 mit automatischer Hochwasserentlastung ab Warnpegel 4.0 m. Experiment: Regenintensitaet auf 9500 erhöhen und Warnpegel auf 3.2 m testen.',
      descEn: 'Storm pulse at hour 20 with spillway opening above 4.0 m. Experiment: raise Regenintensitaet to 9500 and test lowering Warnpegel to 3.2 m.'
    },
    {
      id: 'builtin_project_backlog',
      titleDe: '5. Projekt-Backlog & Team-Kapazität',
      titleEn: '5. Project Backlog & Team Capacity',
      tagDe: 'PULSE • Überlastungs-Spirale',
      tagEn: 'PULSE • Overload Spiral',
      descDe: 'Eine 6-wöchige Auftragswelle erzeugt Überlastung und senkt über Team-Erschöpfung die Produktivität. Experiment: Teamgroesse um +2 erhöhen durchbricht den Teufelskreis.',
      descEn: 'A 6-week workload pulse drives team fatigue and productivity erosion. Experiment: increase Teamgroesse by +2 to break the vicious cycle.'
    }
  ];

  const api = { buildBuiltInTemplates, createStarterModel, EXAMPLE_GUIDES };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else globalScope.SystemSimTemplates = api;
})(typeof window !== 'undefined' ? window : globalThis);
