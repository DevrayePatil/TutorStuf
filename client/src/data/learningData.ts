export type SubjectCategory = 'chemistry' | 'biology' | 'quantitative'
export type SubjectStatus = 'available' | 'learning' | 'completed'

export interface StrongPoint {
  topic: string
  score: number
  tone?: 'primary' | 'accent'
}

export interface AssessmentScoreRow {
  label: string
  score: number
  tone?: 'primary' | 'secondary'
}

export interface Subject {
  id: string
  title: string
  category: SubjectCategory
  categoryLabel: string
  chapters: number
  assessments: number
  summary: string
  heroDescription?: string
  defaultInLibrary: boolean
  status: SubjectStatus
  score?: number
  statusLabel?: string
  progressPercent?: number
  completedTopics?: number
  totalTopics?: number
  nextTopic?: string
  completionDate?: string
  rankSummary?: string
  strongPoints?: StrongPoint[]
  assessmentBreakdown?: AssessmentScoreRow[]
  breakdownHeading?: string
}

export type SessionState = 'done' | 'active' | 'upcoming'

export interface ChapterSession {
  num: string
  shortTitle: string
  title: string
  duration: string
  state: SessionState
  intro: string
  detail: string
}

export interface Chapter {
  id: string
  num: string
  title: string
  shortTitle: string
  description: string
  status: 'completed' | 'active' | 'upcoming'
  score?: number
  isStrongPoint?: boolean
  lessonsCompleted: number
  lessonsTotal: number
  progressPercent: number
  estimateLabel: string
  subtitle: string
  tutorProgress: string
  tutorCta: string
  tutorIntro: string
  tutorTopics: string[]
  ctaLabel: string
  sessions: ChapterSession[]
}

export interface AssessmentQuestion {
  topic: string
  stem: string
  options: [string, string, string, string]
  correct: number
}

export const LEARNER_PROFILE = {
  name: 'Daniel Okafor',
  firstName: 'Daniel',
  avatarUrl: '/images/avatar_daniel.jpg',
  cohortBadge: 'Top 7% Cohort',
  trackSummary:
    'Pre-Med & Molecular Sciences Track · Registered September 2026. Scoring consistently high on quantitative and mechanism-based assessments.',
  streakLabel: '14-day streak',
  overallAvg: 91.4,
  overallDelta: '+3.2%',
  completedSubjectsCount: 2,
  masteredTopicsCount: 26,
  activeSubjectsCount: 2,
  activeTopicsSummary: '10 of 18 topics done',
  assessmentsGradedCount: 18,
  strongPoints: [
    { topic: 'Membrane Transport & Signaling', score: 98, tone: 'primary' as const },
    { topic: 'Stoichiometry & Equilibria', score: 96, tone: 'primary' as const },
    { topic: 'Skeletal & Muscle Mechanics', score: 94, tone: 'primary' as const },
    { topic: 'Carbonyl Reactivity', score: 92, tone: 'accent' as const },
  ],
}

export const SUBJECTS: Subject[] = [
  {
    id: 'biochem',
    title: 'Biochemistry & Metabolism',
    category: 'chemistry',
    categoryLabel: 'Chemistry',
    chapters: 11,
    assessments: 44,
    summary: 'Enzyme kinetics, glycolysis, oxidative phosphorylation, and metabolic regulation.',
    defaultInLibrary: false,
    status: 'available',
  },
  {
    id: 'microbio',
    title: 'Microbiology & Immunology',
    category: 'biology',
    categoryLabel: 'Biology',
    chapters: 9,
    assessments: 36,
    summary: 'Bacterial genetics, viral replication, innate defense, and adaptive antibody response.',
    defaultInLibrary: false,
    status: 'available',
  },
  {
    id: 'genetics',
    title: 'Molecular Genetics',
    category: 'biology',
    categoryLabel: 'Biology',
    chapters: 10,
    assessments: 40,
    summary: 'DNA replication, chromatin remodeling, transcription control, and CRISPR editing.',
    defaultInLibrary: false,
    status: 'available',
  },
  {
    id: 'orgo2',
    title: 'Organic Chemistry II',
    category: 'chemistry',
    categoryLabel: 'Chemistry',
    chapters: 10,
    assessments: 40,
    summary: 'Carbonyl additions, enolate mechanisms, aromatic substitution, and NMR spectroscopy.',
    heroDescription:
      'Reaction mechanisms, spectroscopy, and synthesis pathways. Complete chapter readings and pass each unit assessment to verify mastery.',
    defaultInLibrary: true,
    status: 'learning',
    score: 86,
    statusLabel: 'Proficient',
    progressPercent: 60,
    completedTopics: 6,
    totalTopics: 10,
    nextTopic: 'Enolate Mechanisms',
    strongPoints: [
      { topic: 'Carbonyl Reactivity', score: 92 },
      { topic: 'IR Spectroscopy', score: 89 },
    ],
    breakdownHeading: 'Recent assessment scores',
    assessmentBreakdown: [
      { label: 'Carbonyl Addition Test', score: 92, tone: 'primary' },
      { label: 'IR & NMR Spectroscopy', score: 89, tone: 'primary' },
      { label: 'Conjugated Dienes', score: 77, tone: 'secondary' },
    ],
  },
  {
    id: 'anatomy',
    title: 'Human Anatomy',
    category: 'biology',
    categoryLabel: 'Biology',
    chapters: 12,
    assessments: 48,
    summary: 'Musculoskeletal systems, neuroanatomy pathways, and cardiovascular structure.',
    defaultInLibrary: true,
    status: 'learning',
    score: 88,
    statusLabel: 'Strong',
    progressPercent: 50,
    completedTopics: 4,
    totalTopics: 8,
    nextTopic: 'Renal Physiology',
    strongPoints: [
      { topic: 'Skeletal Mechanics', score: 94 },
      { topic: 'Cranial Nerves', score: 90 },
    ],
    breakdownHeading: 'Recent assessment scores',
    assessmentBreakdown: [
      { label: 'Skeletal & Muscle Mechanics', score: 94, tone: 'primary' },
      { label: 'Cranial Nerves & Reflexes', score: 90, tone: 'primary' },
      { label: 'Cardiovascular Flow', score: 81, tone: 'secondary' },
    ],
  },
  {
    id: 'physics-em',
    title: 'Physics: Electromagnetism',
    category: 'quantitative',
    categoryLabel: 'Physics & Stats',
    chapters: 12,
    assessments: 48,
    summary: "Electrostatics, Gauss's law, DC/AC circuits, magnetic induction, and Maxwell equations.",
    defaultInLibrary: false,
    status: 'available',
  },
  {
    id: 'cellbio',
    title: 'Cell Biology',
    category: 'biology',
    categoryLabel: 'Biology',
    chapters: 14,
    assessments: 56,
    summary: 'Membrane transport, organelle trafficking, signal transduction, and mitosis.',
    defaultInLibrary: true,
    status: 'completed',
    score: 94,
    statusLabel: 'Mastered',
    progressPercent: 100,
    completedTopics: 14,
    totalTopics: 14,
    rankSummary: 'Top 5% on final assessment',
    completionDate: 'Completed Nov 18, 2026',
    strongPoints: [
      { topic: 'Membrane Transport', score: 98 },
      { topic: 'Mitosis Regulation', score: 96 },
      { topic: 'ATP Synthesis', score: 95 },
    ],
    breakdownHeading: 'Final assessment breakdown',
    assessmentBreakdown: [
      { label: 'Membrane Transport & Signaling', score: 98, tone: 'primary' },
      { label: 'Cell Cycle & Mitosis', score: 96, tone: 'primary' },
      { label: 'Transcription & Translation', score: 89, tone: 'primary' },
    ],
  },
  {
    id: 'genchem',
    title: 'General Chemistry',
    category: 'chemistry',
    categoryLabel: 'Chemistry',
    chapters: 12,
    assessments: 48,
    summary: 'Stoichiometry, thermochemistry, chemical equilibrium, and acid–base titrations.',
    defaultInLibrary: true,
    status: 'completed',
    score: 92,
    statusLabel: 'Mastered',
    progressPercent: 100,
    completedTopics: 12,
    totalTopics: 12,
    rankSummary: 'Top 8% on final assessment',
    completionDate: 'Completed Oct 29, 2026',
    strongPoints: [
      { topic: 'Stoichiometry', score: 96 },
      { topic: 'Chemical Equilibria', score: 93 },
      { topic: 'Thermodynamics', score: 91 },
    ],
    breakdownHeading: 'Final assessment breakdown',
    assessmentBreakdown: [
      { label: 'Stoichiometry & Limiting Reagents', score: 96, tone: 'primary' },
      { label: 'Acid–Base Equilibria', score: 93, tone: 'primary' },
      { label: 'Electrochemistry', score: 87, tone: 'primary' },
    ],
  },
  {
    id: 'biostats',
    title: 'Biostatistics & Experimental Design',
    category: 'quantitative',
    categoryLabel: 'Physics & Stats',
    chapters: 8,
    assessments: 32,
    summary: 'Hypothesis testing, confidence intervals, ANOVA, and clinical trial power analysis.',
    defaultInLibrary: false,
    status: 'available',
  },
]

export const ORGO_CHAPTERS: Chapter[] = [
  {
    id: '1',
    num: '01',
    title: 'Structure & Bonding Review',
    shortTitle: '01. Structure & Bonding',
    description: '4 of 4 lessons completed · Hybridization, molecular orbitals, and stereochemical foundations',
    status: 'completed',
    score: 88,
    lessonsCompleted: 4,
    lessonsTotal: 4,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 01: Orbital Geometry & Resonance',
    tutorProgress: '4/4 covered',
    tutorCta: 'Retake Chapter 01 test',
    tutorIntro: 'You already scored 88% on Chapter 01. Which concept would you like to review with me?',
    tutorTopics: [
      'Hybridization & Orbital Geometry',
      'Molecular Orbital Theory',
      'Stereochemical Foundations',
      'Resonance & Delocalization',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: '01. Hybridization', title: 'Hybridization & Orbital Geometry', duration: '7m', state: 'done', intro: 'Carbon forms sp3, sp2, and sp hybrid orbitals to minimize electron-pair repulsion across tetrahedral, trigonal planar, and linear geometries.', detail: 'Un-hybridized p orbitals overlap side-by-side to form pi bonds, locking double-bond rotation and establishing conjugated systems.' },
      { num: '02', shortTitle: '02. Molecular Orbitals', title: 'Molecular Orbital Theory', duration: '8m', state: 'done', intro: 'Constructive and destructive linear combinations of atomic orbitals generate bonding and antibonding molecular orbitals.', detail: 'Understanding HOMO-LUMO energy gaps predicts UV-Vis absorption and pericyclic reactivity.' },
      { num: '03', shortTitle: '03. Stereochemistry', title: 'Stereochemical Foundations', duration: '6m', state: 'done', intro: 'Chiral centers with four distinct substituents exist as non-superimposable enantiomers assigned via Cahn–Ingold–Prelog priority rules.', detail: 'Diastereomers differ at one or more stereocenters without being mirror images, yielding distinct physical properties.' },
      { num: '04', shortTitle: '04. Resonance', title: 'Resonance & Delocalization', duration: '8m', state: 'done', intro: 'Resonance contributors delocalize pi electrons and lone pairs across adjacent p orbitals, lowering the overall potential energy of the molecule.', detail: 'Major contributors maximize full octets and place negative charge on the most electronegative atoms.' },
    ],
  },
  {
    id: '2',
    num: '02',
    title: 'Conjugated Dienes & Resonance',
    shortTitle: '02. Conjugated Dienes',
    description: '4 of 4 lessons completed · 1,2- vs. 1,4-addition and Diels–Alder cycloadditions',
    status: 'completed',
    score: 77,
    lessonsCompleted: 4,
    lessonsTotal: 4,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 02: 1,2- vs. 1,4-Addition',
    tutorProgress: '4/4 covered',
    tutorCta: 'Retake Chapter 02 test',
    tutorIntro: "Your Chapter 02 score is 77% — let's sharpen kinetic vs. thermodynamic control in dienes.",
    tutorTopics: [
      '1,3-Butadiene & Conjugation',
      '1,2- vs. 1,4-Addition',
      'Diels–Alder Cycloadditions',
      'Endo Rule & Stereoselectivity',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: '01. Conjugation', title: '1,3-Butadiene & Conjugation', duration: '6m', state: 'done', intro: 'Alternating single and double bonds allow continuous p-orbital overlap across all four carbons of 1,3-butadiene.', detail: 'This delocalization shortens the central C2–C3 bond and stabilizes conjugated dienes relative to isolated dienes.' },
      { num: '02', shortTitle: '02. 1,2 vs 1,4 Addition', title: '1,2- vs. 1,4-Addition', duration: '9m', state: 'done', intro: 'Electrophilic addition to conjugated dienes proceeds through a resonance-stabilized allylic carbocation intermediate.', detail: 'Low temperatures favor the kinetic 1,2-adduct, whereas higher temperatures equilibrate toward the thermodynamic 1,4-adduct.' },
      { num: '03', shortTitle: '03. Diels–Alder', title: 'Diels–Alder Cycloadditions', duration: '10m', state: 'done', intro: 'A concerted [4+2] cycloaddition joins a conjugated diene and an electron-poor dienophile to form a six-membered cyclohexene ring.', detail: 'The reaction requires the diene to adopt an s-cis conformation and proceeds with complete syn stereospecificity.' },
      { num: '04', shortTitle: '04. Endo Rule', title: 'Endo Rule & Stereoselectivity', duration: '7m', state: 'done', intro: "Secondary orbital overlap between the dienophile's electron-withdrawing group and the diene pi system lowers the endo transition state energy.", detail: 'As a result, the endo diastereomer forms faster as the kinetic product in bridged bicyclic systems.' },
    ],
  },
  {
    id: '3',
    num: '03',
    title: 'Aromaticity & Benzene Rings',
    shortTitle: '03. Aromaticity & Rings',
    description: "5 of 5 lessons completed · Hückel's rule, electrophilic aromatic substitution, and directing effects",
    status: 'completed',
    score: 85,
    lessonsCompleted: 5,
    lessonsTotal: 5,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 03: EAS & Directing Effects',
    tutorProgress: '5/5 covered',
    tutorCta: 'Retake Chapter 03 test',
    tutorIntro: 'You scored 85% on Aromaticity. Pick any directing-group topic to drill.',
    tutorTopics: [
      "Hückel's Rule & Aromatic Ions",
      'Electrophilic Aromatic Substitution',
      'Activating & Deactivating Groups',
      'Ortho/Para vs. Meta Directing',
      'Nucleophilic Aromatic Substitution',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: "01. Hückel's Rule", title: "Hückel's Rule & Aromatic Ions", duration: '7m', state: 'done', intro: 'Cyclic, planar, fully conjugated molecules with 4n + 2 pi electrons exhibit exceptional aromatic stabilization.', detail: "Ions such as cyclopentadienyl anion (6 pi e-) and tropylium cation (6 pi e-) satisfy Hückel's criteria." },
      { num: '02', shortTitle: '02. EAS Mechanism', title: 'Electrophilic Aromatic Substitution', duration: '9m', state: 'done', intro: 'Benzene attacks a strong electrophile to form a resonance-stabilized arenium ion, then loses a proton to restore aromaticity.', detail: 'Because restoring the aromatic ring is strongly exothermic, substitution outcompetes addition.' },
      { num: '03', shortTitle: '03. Ring Substituents', title: 'Activating & Deactivating Groups', duration: '8m', state: 'done', intro: 'Electron-donating groups stabilize the arenium intermediate and accelerate EAS, while electron-withdrawing groups slow the reaction.', detail: 'Resonance donation from –OH or –NH2 outweighs inductive withdrawal, making them strong activators.' },
      { num: '04', shortTitle: '04. Directing Effects', title: 'Ortho/Para vs. Meta Directing', duration: '7m', state: 'done', intro: 'Ortho/para directors place positive charge onto the substituted carbon in a key resonance contributor, stabilizing sigma-complexes.', detail: 'Meta directors avoid placing positive charge adjacent to an electron-withdrawing substituent.' },
      { num: '05', shortTitle: '05. SNAr Reactions', title: 'Nucleophilic Aromatic Substitution', duration: '6m', state: 'done', intro: 'Aryl halides bearing strong ortho/para electron-withdrawing groups undergo addition–elimination via a Meisenheimer complex.', detail: 'The rate-determining step is nucleophilic attack at the ipso carbon, making fluoroarenes surprisingly reactive.' },
    ],
  },
  {
    id: '4',
    num: '04',
    title: 'IR & NMR Spectroscopy',
    shortTitle: '04. IR & NMR Spectra',
    description: '6 of 6 lessons completed · Proton NMR splitting, carbon-13 shifts, and functional group IR bands',
    status: 'completed',
    score: 89,
    isStrongPoint: true,
    lessonsCompleted: 6,
    lessonsTotal: 6,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 04: Combined Structure Elucidation',
    tutorProgress: '6/6 covered',
    tutorCta: 'Retake Chapter 04 test',
    tutorIntro: 'Strong 89% performance on Spectroscopy! Ask me to walk through any NMR splitting pattern.',
    tutorTopics: [
      'IR Functional Group Stretching',
      '1H NMR Chemical Shifts',
      'Spin–Spin Splitting & J-Values',
      '13C NMR & DEPT Analysis',
      'Mass Spec Fragmentation',
      'Combined Structure Elucidation',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: '01. IR Stretching', title: 'IR Functional Group Stretching', duration: '6m', state: 'done', intro: 'Infrared spectroscopy measures bond vibrations; stronger bonds and lighter atoms absorb at higher wavenumbers.', detail: 'Look for broad O–H stretches near 3300 cm-1 and sharp C=O bands around 1715 cm-1.' },
      { num: '02', shortTitle: '02. 1H NMR Shifts', title: '1H NMR Chemical Shifts', duration: '8m', state: 'done', intro: 'Electronegative atoms and pi systems deshield nearby protons, shifting their resonance signals downfield.', detail: 'Integration ratios directly report the relative number of chemically equivalent protons in each environment.' },
      { num: '03', shortTitle: '03. Splitting & J', title: 'Spin–Spin Splitting & J-Values', duration: '9m', state: 'done', intro: 'Adjacent non-equivalent protons split signals according to the n + 1 rule, revealing connectivity across C–C bonds.', detail: 'Coupling constants (J) distinguish cis-alkenes (~10 Hz) from trans-alkenes (~15 Hz).' },
      { num: '04', shortTitle: '04. 13C NMR & DEPT', title: '13C NMR & DEPT Analysis', duration: '7m', state: 'done', intro: 'Broadband-decoupled 13C NMR displays one sharp singlet per unique carbon environment across a 0–220 ppm window.', detail: 'DEPT-135 separates CH/CH3 carbons (positive) from CH2 carbons (negative) and quaternary carbons (absent).' },
      { num: '05', shortTitle: '05. Mass Spec', title: 'Mass Spectrometry Fragmentation', duration: '6m', state: 'done', intro: 'Electron ionization yields the molecular ion (M+) alongside diagnostic fragments formed by alpha-cleavage or McLafferty rearrangement.', detail: 'Isotope clusters such as 3:1 (Cl) and 1:1 (Br) immediately identify halogen substitution.' },
      { num: '06', shortTitle: '06. Structure Elucidation', title: 'Combined Structure Elucidation', duration: '10m', state: 'done', intro: 'Start from the degree of unsaturation (IHD), identify functional groups via IR, and assemble the carbon skeleton with NMR.', detail: 'Cross-check every proposed structure against chemical shifts, splitting patterns, and molecular formula.' },
    ],
  },
  {
    id: '5',
    num: '05',
    title: 'Aldehydes & Ketones',
    shortTitle: '05. Aldehydes & Ketones',
    description: '4 of 4 lessons completed · Nucleophilic addition, hydration, and imine formation',
    status: 'completed',
    score: 84,
    lessonsCompleted: 4,
    lessonsTotal: 4,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 05: Acetals & Imines',
    tutorProgress: '4/4 covered',
    tutorCta: 'Retake Chapter 05 test',
    tutorIntro: "You scored 84% on Aldehydes & Ketones. Let's review acetal protecting groups or imine mechanisms.",
    tutorTopics: [
      'Carbonyl Reactivity & Hydration',
      'Acetal Formation & Protecting Groups',
      'Imine & Enamine Chemistry',
      'Oxidation & Reduction Pathways',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: '01. Carbonyl Reactivity', title: 'Carbonyl Reactivity & Hydration', duration: '6m', state: 'done', intro: 'Aldehydes are more electrophilic than ketones due to reduced steric hindrance and weaker inductive donation.', detail: 'Nucleophilic attack proceeds at the Bürgi–Dunitz angle (~107°) to form a tetrahedral alkoxide intermediate.' },
      { num: '02', shortTitle: '02. Acetals', title: 'Acetal Formation & Protecting Groups', duration: '8m', state: 'done', intro: 'Under acid catalysis with excess alcohol, aldehydes and ketones form acetals that resist strong bases and Grignard reagents.', detail: 'Acetals are cleanly hydrolyzed back to the parent carbonyl in aqueous acid.' },
      { num: '03', shortTitle: '03. Imines & Enamines', title: 'Imine & Enamine Chemistry', duration: '7m', state: 'done', intro: 'Primary amines condense with carbonyls to form imines, while secondary amines yield nucleophilic enamines.', detail: 'Mildly acidic conditions (pH 4–5) protonate the carbinolamine hydroxyl without deactivating the amine.' },
      { num: '04', shortTitle: '04. Redox Pathways', title: 'Oxidation & Reduction Pathways', duration: '7m', state: 'done', intro: 'NaBH4 selectively reduces aldehydes and ketones to alcohols, whereas LiAlH4 also reduces esters and carboxylic acids.', detail: 'Wolff–Kishner and Clemmensen reductions convert carbonyls completely into methylene groups.' },
    ],
  },
  {
    id: '6',
    num: '06',
    title: 'Carbonyl Addition Reactions',
    shortTitle: '06. Carbonyl Addition',
    description: '5 of 5 lessons completed · Grignard reagents, acetals, and Wittig olefination',
    status: 'completed',
    score: 92,
    isStrongPoint: true,
    lessonsCompleted: 5,
    lessonsTotal: 5,
    progressPercent: 100,
    estimateLabel: 'Completed',
    subtitle: 'Guided review · Chapter 06: Grignard & Wittig',
    tutorProgress: '5/5 covered',
    tutorCta: 'Retake Chapter 06 test',
    tutorIntro: '92% mastery in Carbonyl Addition — one of your strongest chapters.',
    tutorTopics: [
      'Grignard & Organolithium Additions',
      'Cyanohydrin Formation',
      'Wittig Olefination & Ylides',
      'Baeyer–Villiger Oxidation',
      'Carbonyl Synthesis Workshop',
    ],
    ctaLabel: 'Retake unit test',
    sessions: [
      { num: '01', shortTitle: '01. Grignard Reagents', title: 'Grignard & Organolithium Additions', duration: '7m', state: 'done', intro: 'Organomagnesium and organolithium reagents act as powerful carbon nucleophiles to forge new C–C bonds.', detail: 'Protic functional groups (–OH, –NH) must be protected first because they protonate Grignard reagents.' },
      { num: '02', shortTitle: '02. Cyanohydrins', title: 'Cyanohydrin Formation', duration: '5m', state: 'done', intro: 'Cyanide ion adds reversibly to aldehydes and unhindered ketones to generate cyanohydrins.', detail: 'The resulting nitrile can be hydrolyzed to an alpha-hydroxy carboxylic acid or reduced to a beta-amino alcohol.' },
      { num: '03', shortTitle: '03. Wittig Reaction', title: 'Wittig Olefination & Ylides', duration: '9m', state: 'done', intro: 'Phosphorus ylides react with aldehydes and ketones via an oxaphosphetane intermediate to install an alkene at a precise position.', detail: 'Unstabilized ylides favor Z-alkenes, while resonance-stabilized ylides yield predominantly E-alkenes.' },
      { num: '04', shortTitle: '04. Baeyer–Villiger', title: 'Baeyer–Villiger Oxidation', duration: '6m', state: 'done', intro: 'Peroxyacids insert an oxygen atom next to a ketone carbonyl to produce an ester with retention of stereochemistry.', detail: 'Migratory aptitude follows H > 3° > 2° ≈ phenyl > 1° > methyl.' },
      { num: '05', shortTitle: '05. Synthesis Workshop', title: 'Carbonyl Synthesis Workshop', duration: '8m', state: 'done', intro: 'Combine retrosynthetic disconnections at alcohol C–C bonds with protecting-group strategies for multistep synthesis.', detail: 'Always verify chemoselectivity when both aldehyde and ester functional groups are present.' },
    ],
  },
  {
    id: '7',
    num: '07',
    title: 'Enolate Mechanisms & Aldol Condensations',
    shortTitle: '07. Enolate Mechanisms',
    description: '3 of 5 lessons completed · Alpha-carbon acidity, kinetic vs. thermodynamic enolates, and Claisen condensations',
    status: 'active',
    lessonsCompleted: 3,
    lessonsTotal: 5,
    progressPercent: 60,
    estimateLabel: '60% read · Test ready',
    subtitle: 'Guided lesson · Chapter 07: Aldol Addition & Condensation',
    tutorProgress: '3/5 covered',
    tutorCta: 'Start Chapter 07 test',
    tutorIntro:
      'Welcome back, Daniel. Since you scored 92% on Carbonyl Addition, let’s build directly on nucleophilic attack to master Enolate Mechanisms & Aldol Condensations.',
    tutorTopics: [
      'Alpha-Carbon Acidity',
      'Kinetic Enolates',
      'Enolate Alkylation',
      'Aldol Addition',
      'Claisen Condensations',
    ],
    ctaLabel: 'Start unit test',
    sessions: [
      { num: '01', shortTitle: '01. Alpha-Carbon Acidity', title: 'Alpha-Carbon Acidity & pKa', duration: '6m', state: 'done', intro: 'Protons alpha to a carbonyl have pKa values around 19–20 because the conjugate base is resonance-stabilized across oxygen and carbon.', detail: 'Beta-dicarbonyl compounds are even more acidic (pKa ~9–11), allowing quantitative deprotonation with alkoxide bases.' },
      { num: '02', shortTitle: '02. Kinetic Enolates', title: 'Kinetic vs. Thermodynamic Enolates', duration: '9m', state: 'done', intro: 'Bulky strong bases such as LDA at −78 °C remove the less hindered alpha-proton to form the kinetic enolate.', detail: 'Reversible bases like NaOEt at room temperature equilibrate to the more substituted thermodynamic enolate.' },
      { num: '03', shortTitle: '03. Enolate Alkylation', title: 'Enolate Alkylation Pathways', duration: '7m', state: 'done', intro: 'Enolates undergo SN2 alkylation at the alpha-carbon with primary alkyl halides, methyl halides, and allylic/benzylic electrophiles.', detail: 'Use a single equivalent of LDA in THF to prevent polyalkylation and self-condensation.' },
      { num: '04', shortTitle: '04. Aldol Addition', title: 'Aldol Addition & Condensation', duration: '8m', state: 'active', intro: 'In an aldol addition, an enolate ion acts as a carbon nucleophile and attacks the electrophilic carbonyl carbon of a second aldehyde or ketone. Protonation of the resulting alkoxide yields a β-hydroxy carbonyl.', detail: 'Although hydroxide is a poor leaving group in standard E2 eliminations, the E1cb pathway succeeds because the α-proton sits adjacent to a carbonyl and the resulting alkene is stabilized by conjugation.' },
      { num: '05', shortTitle: '05. Claisen Condensations', title: 'Claisen & Dieckmann Condensations', duration: '10m', state: 'upcoming', intro: 'Esters with at least two alpha-protons condense under alkoxide base to form beta-keto esters.', detail: 'Deprotonation of the doubly alpha-acidic product drives the equilibrium forward until acidic workup.' },
    ],
  },
  {
    id: '8',
    num: '08',
    title: 'Carboxylic Acid Derivatives',
    shortTitle: '08. Carboxylic Acids',
    description: '4 lessons · Nucleophilic acyl substitution, esters, amides, and anhydrides',
    status: 'upcoming',
    lessonsCompleted: 0,
    lessonsTotal: 4,
    progressPercent: 0,
    estimateLabel: 'Est. 45 min',
    subtitle: 'Guided preview · Chapter 08: Nucleophilic Acyl Substitution',
    tutorProgress: '0/4 covered',
    tutorCta: 'Start Chapter 08 test',
    tutorIntro: 'Ready to preview Chapter 08? We will start with the addition–elimination mechanism of acyl derivatives.',
    tutorTopics: [
      'Nucleophilic Acyl Substitution',
      'Acid Chlorides & Anhydrides',
      'Esters & Fischer Esterification',
      'Amides & Nitrile Hydrolysis',
    ],
    ctaLabel: 'Start unit test',
    sessions: [
      { num: '01', shortTitle: '01. Acyl Substitution', title: 'Nucleophilic Acyl Substitution', duration: '8m', state: 'upcoming', intro: 'Carboxylic acid derivatives react via a two-step addition–elimination pathway through a tetrahedral intermediate.', detail: 'Reactivity follows leaving-group ability: acid chlorides > anhydrides > esters > amides.' },
      { num: '02', shortTitle: '02. Acid Chlorides', title: 'Acid Chlorides & Anhydrides', duration: '7m', state: 'upcoming', intro: 'SOCl2 converts carboxylic acids into highly reactive acid chlorides capable of forming any less reactive acyl derivative.', detail: 'Pyridine scavenges HCl byproduct to keep the reaction mild and high-yielding.' },
      { num: '03', shortTitle: '03. Fischer Esterification', title: 'Esters & Fischer Esterification', duration: '9m', state: 'upcoming', intro: 'Carboxylic acids and alcohols equilibrate to esters under catalytic acid when water is removed.', detail: 'Base-promoted saponification hydrolyzes esters irreversibly via carboxylate formation.' },
      { num: '04', shortTitle: '04. Amides & Nitriles', title: 'Amides & Nitrile Hydrolysis', duration: '8m', state: 'upcoming', intro: 'Amide resonance stabilizes the C–N bond, requiring vigorous acid or base with heat for hydrolysis.', detail: 'Nitriles hydrolyze first to primary amides and then to carboxylic acids.' },
    ],
  },
  {
    id: '9',
    num: '09',
    title: 'Amines & Heterocycles',
    shortTitle: '09. Amines & Rings',
    description: '5 lessons · Basicity trends, reductive amination, and diazonium coupling',
    status: 'upcoming',
    lessonsCompleted: 0,
    lessonsTotal: 5,
    progressPercent: 0,
    estimateLabel: 'Est. 50 min',
    subtitle: 'Guided preview · Chapter 09: Basicity & Reductive Amination',
    tutorProgress: '0/5 covered',
    tutorCta: 'Start Chapter 09 test',
    tutorIntro: 'Let’s preview amine basicity, reductive amination, and aromatic heterocycles.',
    tutorTopics: [
      'Amine Basicity & Structure',
      'Reductive Amination',
      'Hofmann & Curtius Rearrangements',
      'Diazonium Salts & Coupling',
      'Aromatic Heterocycles',
    ],
    ctaLabel: 'Start unit test',
    sessions: [
      { num: '01', shortTitle: '01. Amine Basicity', title: 'Amine Basicity & Structure', duration: '6m', state: 'upcoming', intro: 'Aliphatic amines have conjugate-acid pKa values near 10–11, whereas arylamines are much weaker bases due to lone-pair delocalization.', detail: 'Electron-donating substituents increase basicity; electron-withdrawing groups decrease it.' },
      { num: '02', shortTitle: '02. Reductive Amination', title: 'Reductive Amination', duration: '8m', state: 'upcoming', intro: 'Condensation of an aldehyde or ketone with an amine followed by NaBH3CN reduction cleanly yields primary, secondary, or tertiary amines.', detail: 'This avoids the over-alkylation mixture common in direct SN2 amine alkylation.' },
      { num: '03', shortTitle: '03. Rearrangements', title: 'Hofmann & Curtius Rearrangements', duration: '9m', state: 'upcoming', intro: 'Primary amides (Hofmann) and acyl azides (Curtius) rearrange with loss of one carbon to give primary amines via isocyanate intermediates.', detail: 'Migration occurs with complete retention of configuration at a chiral alpha-carbon.' },
      { num: '04', shortTitle: '04. Diazonium Salts', title: 'Diazonium Salts & Coupling', duration: '7m', state: 'upcoming', intro: 'Primary arylamines react with NaNO2/HCl at 0 °C to form aryldiazonium salts, unlocking Sandmeyer and azo-coupling reactions.', detail: 'Nitrogen gas serves as an exceptional leaving group for installing halogens, –CN, or –OH.' },
      { num: '05', shortTitle: '05. Heterocycles', title: 'Aromatic Heterocycles', duration: '8m', state: 'upcoming', intro: 'Pyrrole, furan, and thiophene are electron-rich 6-pi-electron aromatics, while pyridine is electron-poor like nitrobenzene.', detail: "Pyridine's lone pair sits in an sp2 orbital orthogonal to the aromatic pi cloud, preserving basicity." },
    ],
  },
  {
    id: '10',
    num: '10',
    title: 'Biomolecules & Multistep Synthesis',
    shortTitle: '10. Biomolecules',
    description: '6 lessons · Carbohydrates, amino acids, and final cumulative subject assessment',
    status: 'upcoming',
    lessonsCompleted: 0,
    lessonsTotal: 4,
    progressPercent: 0,
    estimateLabel: 'Final unit',
    subtitle: 'Guided preview · Chapter 10: Multistep Synthesis',
    tutorProgress: '0/4 covered',
    tutorCta: 'Start Chapter 10 test',
    tutorIntro: 'In this final unit we bring together synthesis planning across biomolecules.',
    tutorTopics: [
      'Monosaccharides & Mutarotation',
      'Amino Acids & Peptide Bonds',
      'Lipids & Nucleic Acid Chemistry',
      'Cumulative Multistep Synthesis',
    ],
    ctaLabel: 'Start unit test',
    sessions: [
      { num: '01', shortTitle: '01. Monosaccharides', title: 'Monosaccharides & Mutarotation', duration: '8m', state: 'upcoming', intro: 'Open-chain aldoses cyclize intramolecularly into five- or six-membered hemiacetals, creating alpha and beta anomers.', detail: 'Equilibration between anomers in aqueous solution causes mutarotation of optical rotation.' },
      { num: '02', shortTitle: '02. Amino Acids', title: 'Amino Acids & Peptide Bonds', duration: '9m', state: 'upcoming', intro: 'Alpha-amino acids exist as zwitterions at physiological pH and link via amide bonds to form peptides.', detail: 'Solid-phase peptide synthesis uses Boc or Fmoc protecting groups with DCC coupling.' },
      { num: '03', shortTitle: '03. Lipids & Nucleic Acids', title: 'Lipids & Nucleic Acid Chemistry', duration: '7m', state: 'upcoming', intro: 'Triacylglycerols store energy as fatty-acid esters of glycerol, while DNA and RNA link nucleosides via phosphodiester bridges.', detail: 'Hydrogen bonding between complementary purine and pyrimidine bases stabilizes the double helix.' },
      { num: '04', shortTitle: '04. Multistep Synthesis', title: 'Cumulative Multistep Synthesis', duration: '12m', state: 'upcoming', intro: 'Integrate enolate C–C bond formation, carbonyl redox control, and aromatic substitution into cohesive synthetic routes.', detail: 'Work backward one bond at a time from target functional groups to commercial starting materials.' },
    ],
  },
]

export const TUTOR_QUICK_PROMPTS = [
  {
    label: 'What changes with heat?',
    prompt: 'Show what changes when we heat the aldol product',
    reply:
      'When you heat 3-hydroxybutanal above 60 °C in base, it undergoes E1cb dehydration: hydroxide removes an α-proton to form an enolate, then kicks out –OH to yield conjugated but-2-enal.',
  },
  {
    label: 'Give me a practice problem',
    prompt: 'Give me a quick aldol practice problem',
    reply:
      'Practice: Predict the major product when propanal reacts with aqueous NaOH at 5 °C. Hint: count the carbons carefully—propanal (3C) + propanal (3C) forms a 6-carbon β-hydroxy aldehyde!',
  },
  {
    label: 'Avoid mixed aldol products',
    prompt: 'How do I avoid mixed aldol side products?',
    reply:
      'Use one aldehyde with no α-protons (like benzaldehyde or formaldehyde) and slowly add the enolizable carbonyl, or pre-form the enolate quantitatively with LDA at −78 °C.',
  },
]

export const ASSESSMENT_QUESTIONS: AssessmentQuestion[] = [
  {
    topic: 'Alpha-Carbon Acidity & pKa',
    stem: 'Which carbonyl compound has the lowest pKa for its most acidic α-proton in aqueous or DMSO solution?',
    options: [
      'Pentane-2,4-dione (a β-diketone)',
      'Acetone',
      'Ethyl acetate',
      'N,N-dimethylacetamide',
    ],
    correct: 0,
  },
  {
    topic: 'Kinetic vs. Thermodynamic Enolates',
    stem: 'Which base and temperature combination selectively generates the kinetic enolate of 2-methylcyclohexanone?',
    options: [
      'NaOEt in ethanol at 25 °C',
      'LDA in THF at −78 °C',
      'Aqueous NaOH at 60 °C',
      'KOtBu in tert-butanol at 40 °C',
    ],
    correct: 1,
  },
  {
    topic: 'Enolate Alkylation Pathways',
    stem: 'Why should a primary alkyl halide be used instead of a tertiary alkyl halide during enolate alkylation?',
    options: [
      'Tertiary halides undergo competing E2 elimination with the basic enolate',
      'Primary halides form more stable carbocations',
      'Tertiary halides react too slowly to deprotonate the α-carbon',
      'Primary halides favor O-alkylation exclusively',
    ],
    correct: 0,
  },
  {
    topic: 'Aldol Addition & Condensation',
    stem: 'Which major organic product forms when cyclohexanone is treated with LDA in THF at −78 °C, followed by addition of benzaldehyde and mild aqueous workup at 5 °C?',
    options: [
      '2-(hydroxy(phenyl)methyl)cyclohexan-1-one (aldol addition product)',
      '(E)-2-benzylidenecyclohexan-1-one (E1cb dehydration product)',
      '1-benzylcyclohexan-1-ol (direct carbonyl addition)',
      '2-benzoylcyclohexan-1-one (Claisen condensation product)',
    ],
    correct: 0,
  },
  {
    topic: 'Aldol Dehydration (E1cb)',
    stem: 'What drives the E1cb dehydration of a β-hydroxy ketone upon heating in base?',
    options: [
      'Formation of a conjugated α,β-unsaturated carbonyl system',
      'Protonation of the ketone oxygen to form a carbocation',
      'Loss of CO2 from a β-keto acid intermediate',
      'Direct SN2 displacement of hydroxide by water',
    ],
    correct: 0,
  },
  {
    topic: 'Crossed Aldol Reactions',
    stem: 'Which aldehyde can serve as an electrophile in a crossed aldol reaction without undergoing self-condensation?',
    options: [
      'Benzaldehyde (no α-protons)',
      'Propanal',
      'Butanal',
      '2-methylpropanal',
    ],
    correct: 0,
  },
  {
    topic: 'Intramolecular Aldol Cyclization',
    stem: 'When heptane-2,6-dione is treated with aqueous NaOH and heat, which ring size forms preferentially?',
    options: [
      'A 6-membered cyclohexenone ring',
      'A 4-membered cyclobutenone ring',
      'A 3-membered cyclopropenone ring',
      'An 8-membered cyclooctenone ring',
    ],
    correct: 0,
  },
  {
    topic: 'Claisen Condensation',
    stem: 'Why is a full stoichiometric equivalent of alkoxide base required in a Claisen condensation?',
    options: [
      'Deprotonation of the doubly α-acidic β-keto ester drives the equilibrium forward',
      'The alkoxide acts as a leaving group in the final step',
      'Two equivalents of ester are hydrolyzed to carboxylic acids',
      'The base prevents enolate formation',
    ],
    correct: 0,
  },
  {
    topic: 'Dieckmann Cyclization',
    stem: 'Which diester undergoes Dieckmann cyclization with NaOEt followed by H3O+ workup to form a 5-membered β-keto ester?',
    options: [
      'Diethyl adipate (1,6-diester)',
      'Diethyl oxalate (1,2-diester)',
      'Diethyl malonate (1,3-diester)',
      'Diethyl succinate (1,4-diester)',
    ],
    correct: 0,
  },
  {
    topic: 'Malonic Ester Synthesis',
    stem: 'What is the final organic product after alkylating diethyl malonate with 1-bromobutane, followed by aqueous acid hydrolysis and heating?',
    options: [
      'Hexanoic acid',
      'Pentan-2-one',
      'Butanoic acid',
      'Diethyl butylmalonate',
    ],
    correct: 0,
  },
  {
    topic: 'Acetoacetic Ester Synthesis',
    stem: 'Acetoacetic ester synthesis is primarily used to prepare which class of compounds?',
    options: [
      'Substituted methyl ketones',
      'Symmetrical anhydrides',
      'Primary amines',
      'α-Hydroxy nitriles',
    ],
    correct: 0,
  },
  {
    topic: 'Michael Addition & Robinson Annulation',
    stem: 'In a Robinson annulation, which two reaction steps occur in sequence to build a 6-membered cyclohexenone ring?',
    options: [
      'Michael 1,4-addition followed by intramolecular aldol condensation',
      'Diels–Alder cycloaddition followed by ozonolysis',
      'Wittig olefination followed by Baeyer–Villiger oxidation',
      'Grignard addition followed by Fischer esterification',
    ],
    correct: 0,
  },
]
