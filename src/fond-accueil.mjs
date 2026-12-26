// Fond d'accueil « Cire et Ferraille cire-bougie », sorti de l'outil Fonds d'accueil
// Pour le rouvrir dans l'outil, colle ce fichier entier dans « Coller des réglages »
// {"fond":"Cire et Ferraille cire-bougie","matiere_a":"nuees","mariage":"creuser","decoupe":"pixels","tramage":"damier","sortie":"fonte","lecture":"clair","dosage":0.75,"bord":0.5,"ecart":0.9,"a_taille":1.3,"b_taille":1.2,"vitesse":0.3,"equilibre":-0.25,"aplats":0.15,"nuance":0.1,"vignette":0.65,"vignette_taille":0.65,"grain":0.12,"decoupe_nombre":120,"tramage_etendue":0.8,"balayage":0.3,"bombe":0.12,"bouton_lueur":0.6,"sortie_duree":1.4,"lecture_force":0.85,"a_veines":0.4,"a_details":2,"b_filets":0.8,"couleur_1":"#0b0806","couleur_2":"#241812","couleur_3":"#4a3626","couleur_4":"#d9661f","couleur_5":"#ffd27a","couleur_bouton":"#ffd27a","couleur_sortie":"#0b0806","couleur_sortie_bord":"#ffb347","options.":1,"options.zoom":1.4,"options.vitesse":0.14,"options.contraste":0.96,"options.luminosite":0.85,"pause.":1,"pause.saturation":0.15,"pause.luminosite":0.6,"pause.vitesse":0.06,"defaite.":1,"defaite.couleur_1":"#0a0303","defaite.couleur_2":"#1f0908","defaite.couleur_3":"#421411","defaite.couleur_4":"#992920","defaite.couleur_5":"#f1493e","defaite.contraste":1.62,"defaite.vitesse":0.38}
// Pour un projet avec import : import { creerFond } from './fond-accueil.mjs'; const fond = creerFond();
const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 taille;
uniform vec2 pointeur;
uniform float temps;
uniform vec4 cadre_texte; // le cadre de tout le texte du menu : pareil
uniform vec4 bouton; // le bouton choisi : son centre, puis sa demi-taille, dans les memes unites que p
uniform vec3 moment; // sa presence de 0 a 1, les secondes depuis ce choix, la transition de 0 a 1
out vec4 sortie;
uniform vec3 couleur_1; // Couleur 1
uniform vec3 couleur_2; // Couleur 2
uniform vec3 couleur_3; // Couleur 3
uniform vec3 couleur_4; // Couleur 4
uniform vec3 couleur_5; // Couleur 5
uniform vec3 couleur_bouton; // Couleur de la lueur
uniform vec3 couleur_sortie; // Couleur de fin
uniform vec3 couleur_sortie_bord; // Couleur du bord
uniform float dosage; // Part de B, de 0.0 a 1.0
uniform float bord; // Douceur du bord, de 0.0 a 1.0
uniform float ecart; // Ecart de couleur, de -1.0 a 1.0
uniform float a_taille; // Taille du motif, de 0.2 a 5.0
uniform float a_vitesse; // Vitesse propre, de 0.0 a 3.0
uniform float a_graine; // Tirage, de 0.0 a 50.0
uniform float a_deformation; // Deformation, de 0.0 a 1.6
uniform float a_rugosite; // Rugosite, de 0.15 a 0.8
uniform float a_veines; // Veines, de 0.0 a 1.0
uniform float a_details; // Details, de 1.0 a 6.0
uniform float b_taille; // Taille du motif, de 0.2 a 5.0
uniform float b_vitesse; // Vitesse propre, de 0.0 a 3.0
uniform float b_graine; // Tirage, de 0.0 a 50.0
uniform float b_remous; // Coups de cuillere, de 0.0 a 2.0
uniform float b_mousse; // Mousse, de 0.1 a 0.75
uniform float b_filets; // Filets de lait, de 0.0 a 1.0
uniform float b_tours; // Tours, de 1.0 a 7.0
uniform float zoom; // Zoom, de 0.25 a 4.0
uniform float vitesse; // Vitesse generale, de 0.0 a 3.0
uniform float contraste; // Contraste, de 0.1 a 4.0
uniform float equilibre; // Equilibre sombre ou clair, de -1.0 a 1.0
uniform float aplats; // Aplats, de 0.0 a 1.0
uniform float nuance; // Nuances, de 0.0 a 1.5
uniform float vignette; // Bords assombris, de 0.0 a 1.0
uniform float vignette_taille; // Etendue des bords, de 0.0 a 1.0
uniform float grain; // Grain, de 0.0 a 1.0
uniform float decoupe_nombre; // Pieces dans la hauteur, de 4.0 a 400.0
uniform float tramage_force; // Palette stricte, de 0.0 a 1.0
uniform float tramage_etendue; // Melange point par point, de 0.0 a 1.0
uniform float balayage; // Lignes de l'ecran, de 0.0 a 1.0
uniform float balayage_nombre; // Nombre de lignes, de 60.0 a 480.0
uniform float bombe; // Ecran bombe, de 0.0 a 1.0
uniform float bouton_lueur; // Lueur, de 0.0 a 1.0
uniform float bouton_portee; // Portee, de 0.05 a 1.2
uniform float sortie_bord; // Douceur du front, de 0.0 a 1.0
uniform float sortie_lisere; // Bord lumineux, de 0.0 a 1.0
uniform float sortie_elan; // Elan vers le bouton, de 0.0 a 1.0
uniform float lecture_force; // Force, de 0.0 a 1.0
uniform float lecture_calme; // Calmer le motif, de 0.0 a 1.0
uniform float lecture_marge; // Etendue autour du texte, de 0.02 a 1.0

// Tourne un point autour de l'origine
vec2 tourne(vec2 p, float angle) {
	float c = cos(angle);
	float s = sin(angle);
	return vec2(c * p.x - s * p.y, s * p.x + c * p.y);
}

// Un nombre au hasard par case, toujours le meme (d'apres Dave Hoskins, "Hash without Sine", licence MIT)
float hasard(vec2 p) {
	vec3 q = fract(vec3(p.x, p.y, p.x) * 0.1031);
	q += dot(q, q.yzx + 33.33);
	return fract((q.x + q.y) * q.z);
}

// Un nombre au hasard pour chacun des quatre coins d'une case. Calcul exact, donc identique sur toutes les cartes graphiques
// (permutation x -> (34x + 10)x modulo 289, d'apres Stefan Gustavson et Ian McEwan, licence MIT)
vec4 brasse(vec4 x) {
	x = (34.0 * x + 10.0) * x;
	return x - 289.0 * floor(x / 289.0);
}
vec4 coins(vec2 i) {
	i -= 289.0 * floor(i / 289.0);
	return brasse(brasse(vec4(i.x, i.x + 1.0, i.x, i.x + 1.0)) + vec4(i.y, i.y, i.y + 1.0, i.y + 1.0)) / 289.0;
}

// Bruit a fleches tournantes : le motif change sur place, sans glisser. Rend deux valeurs entre -1 et 1
vec2 bruit(vec2 p, float t) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec4 h = coins(i);
	vec4 a = h * 6.2831853 + t * (0.6 + 0.8 * fract(h * 57.0));
	vec4 c = cos(a);
	vec4 s = sin(a);
	vec4 x = vec4(f.x, f.x - 1.0, f.x, f.x - 1.0);
	vec4 y = vec4(f.y, f.y, f.y - 1.0, f.y - 1.0);
	vec4 m = c * x + s * y;
	vec4 n = c * y - s * x;
	return 1.4 * vec2(mix(mix(m.x, m.y, u.x), mix(m.z, m.w, u.x), u.y), mix(mix(n.x, n.y, u.x), mix(n.z, n.w, u.x), u.y));
}

// Plusieurs tailles de bruit superposees (n = nombre de tailles, rugosite = force des petites)
vec2 nappe(vec2 p, float t, float rugosite, float n) {
	vec2 somme = vec2(0.0, 0.0);
	float poids = 1.0;
	float total = 0.0;
	for (int i = 0; i < 6; i++) {
		float part = clamp(n - float(i), 0.0, 1.0);
		if (part <= 0.0) { break; }
		somme += part * poids * bruit(p, t);
		total += part * poids;
		p = tourne(p, 0.62) * 2.03 + vec2(17.3, 9.1);
		t *= 1.27;
		poids *= rugosite;
	}
	return somme / total;
}

// Courant qui tourne en rond sans jamais se tasser : il emporte la matiere comme une cuillere
vec2 remous(vec2 p, float t) {
	vec2 i = floor(p);
	vec2 f = p - i;
	vec2 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
	vec2 v = 30.0 * f * f * (f * (f - 2.0) + 1.0);
	vec4 h = coins(i);
	vec4 a = h * 6.2831853 + t * (0.6 + 0.8 * fract(h * 57.0));
	vec4 c = cos(a);
	vec4 s = sin(a);
	vec4 m = c * vec4(f.x, f.x - 1.0, f.x, f.x - 1.0) + s * vec4(f.y, f.y, f.y - 1.0, f.y - 1.0);
	float gx = mix(mix(c.x, c.y, u.x), mix(c.z, c.w, u.x), u.y) + v.x * mix(m.y - m.x, m.w - m.z, u.y);
	float gy = mix(mix(s.x, s.y, u.x), mix(s.z, s.w, u.x), u.y) + v.y * mix(m.z - m.x, m.w - m.y, u.x);
	return vec2(gy, -gx);
}

// La hauteur se promene dans la palette, aller puis retour : rend un nombre entre 0 et 4
float etage(float y) {
	return 4.0 - 4.0 * abs(y - 2.0 * floor(0.5 * y) - 1.0);
}

// Degrade a cinq couleurs. x va de 0 a 4 ; flou = epaisseur d'un pixel, pour des bords lisses
vec3 rampe(float x, float flou) {
	float i = clamp(floor(x), 0.0, 3.0);
	float l = clamp(max(0.5 - 0.5 * aplats, flou), 0.001, 0.5);
	float f = smoothstep(0.5 - l, 0.5 + l, x - i);
	vec3 a = couleur_1;
	vec3 b = couleur_2;
	if (i > 2.5) { a = couleur_4; b = couleur_5; }
	else if (i > 1.5) { a = couleur_3; b = couleur_4; }
	else if (i > 0.5) { a = couleur_2; b = couleur_3; }
	vec3 moyenne = 0.2 * (couleur_1 * couleur_1 + couleur_2 * couleur_2 + couleur_3 * couleur_3 + couleur_4 * couleur_4 + couleur_5 * couleur_5);
	return sqrt(mix(mix(a * a, b * b, f), moyenne, smoothstep(0.6, 2.4, flou)));
}

// 1 sur le bouton choisi, puis de moins en moins en s'eloignant
float presence(vec2 p, vec4 choisi) {
	vec2 autour = (p - choisi.xy) / (choisi.zw + bouton_portee);
	return exp(-1.5 * dot(autour, autour));
}

// Tramage ordonne (matrice de Bayer 8 par 8) : un seuil entre 0 et 1 par point
float seuils(vec2 c) {
	float somme = 0.0078125;
	float poids = 0.25;
	for (int i = 0; i < 3; i++) {
		vec2 b = c - 2.0 * floor(0.5 * c);
		somme += poids * (2.0 * b.x + 3.0 * b.y - 4.0 * b.x * b.y);
		c = floor(0.5 * c);
		poids *= 0.25;
	}
	return somme;
}

// 1 dans un cadre (centre, demi-taille), puis de moins en moins jusqu'a la marge
float dans_cadre(vec2 p, vec4 c, float marge) {
	return 1.0 - smoothstep(0.0, marge, length(max(abs(p - c.xy) - c.zw, 0.0)));
}

// Ramene une couleur a la palette : la plus proche des cinq, melee point par point a celle qui l'aide le mieux
vec4 plus_proche(vec3 c, vec3 essai, vec4 mieux) {
	float d = dot(c - essai, c - essai);
	if (d < mieux.w) { return vec4(essai, d); }
	return mieux;
}
vec4 complice(vec3 c, vec3 a, vec3 essai, vec4 mieux) {
	vec3 v = essai - a;
	float l = dot(v, v);
	if (l < 0.0004) { return mieux; }
	vec3 reste = c - a - v * clamp(dot(c - a, v) / l, 0.0, 1.0);
	float d = dot(reste, reste) + 0.06 * l;
	if (d < mieux.w) { return vec4(essai, d); }
	return mieux;
}
vec3 stricte(vec3 c, float seuil) {
	vec4 a = plus_proche(c, couleur_5, plus_proche(c, couleur_4, plus_proche(c, couleur_3, plus_proche(c, couleur_2, plus_proche(c, couleur_1, vec4(c, 9.0))))));
	vec4 b = complice(c, a.xyz, couleur_5, complice(c, a.xyz, couleur_4, complice(c, a.xyz, couleur_3, complice(c, a.xyz, couleur_2, complice(c, a.xyz, couleur_1, vec4(a.xyz, 9.0))))));
	vec3 v = b.xyz - a.xyz;
	return dot(c - a.xyz, v) > seuil * max(dot(v, v), 0.0001) ? b.xyz : a.xyz;
}

// PIXELS : des carres
vec4 piece(vec2 q) {
	vec2 i = floor(q);
	vec2 d = 0.5 - abs(q - i - 0.5);
	return vec4(i + 0.5, min(d.x, d.y), i.x + 57.0 * i.y);
}

// NUEES : un nuage plie dans un nuage, plie dans un nuage
vec2 nuees(vec2 p, float t, float graine, vec4 r) {
	p += vec2(graine * 7.31, graine * -3.17);
	vec2 q = nappe(p, t, r.y, r.w);
	vec2 w = nappe(p + 2.6 * r.x * q + vec2(1.7, 9.2), t * 0.8, r.y, r.w);
	float v = nappe(p + 3.4 * r.x * w + vec2(8.3, 2.8), t * 0.6, r.y, r.w).x;
	float h = mix(0.5 + 0.85 * v, 1.0 - 1.9 * (sqrt(v * v + 0.002) - 0.045), r.z);
	return vec2(h, clamp(1.3 * length(w), 0.0, 1.0));
}

// CAFE : des courants de plus en plus petits emportent une nappe de lait
vec2 cafe(vec2 p, float t, float graine, vec4 r) {
	p += vec2(graine * 5.13, graine * 4.71);
	vec2 q = p;
	float f = 0.8;
	for (int i = 0; i < 7; i++) {
		float part = clamp(r.w - float(i), 0.0, 1.0);
		if (part <= 0.0) { break; }
		q += 0.34 * part * r.x * remous(q * f + vec2(3.1, 7.7), t) / f;
		f *= 1.55;
	}
	vec2 n = nappe(vec2(q.x * 0.7 + 4.1, q.y * 1.5 + 1.3), t * 0.3, r.y, 3.0);
	float lait = 1.0 - clamp(sqrt(4.0 * n.x * n.x + 0.012) - 0.11, 0.0, 1.0); // crete du filet, un peu arrondie
	float h = mix(0.5 + 0.9 * n.x, lait * lait, r.z);
	return vec2(h, clamp(0.8 * length(q - p), 0.0, 1.0));
}

// LE MOTIF, sans couleur : x = hauteur, y = place dans la palette, z = bord de la feuille du dessus
vec3 motif(vec2 p, vec2 cadre, float t, vec2 doigt, vec4 choisi, vec3 jeu) {
	vec2 ici = p;
	// --- Transition : jeu.z va de 0 a 1
	p = choisi.xy + (p - choisi.xy) * (1.0 - 0.85 * sortie_elan * jeu.z * jeu.z);

	// --- Espace : ou regarde-t-on ?
	vec2 q = p;
	q /= zoom;

	// --- Matiere : x = hauteur, y = nuance
	vec2 a = nuees(q / a_taille, t * a_vitesse, a_graine, vec4(a_deformation, a_rugosite, a_veines, a_details));
	vec2 b = cafe(q / b_taille, t * b_vitesse, b_graine, vec4(b_remous, b_mousse, b_filets, b_tours));
	float trou = 1.0 - smoothstep(0.45 - 0.45 * bord, 0.5 + 0.5 * bord, a.x - 1.0 + dosage);
	vec2 m = vec2(a.x * mix(1.0, b.x, trou), mix(a.y, b.y, trou));
	float h = 0.5 + (m.x - 0.5) * contraste + 0.5 * equilibre;
	h = mix(h, 0.4, lecture_calme * dans_cadre(ici, cadre_texte, lecture_marge)); // le motif se calme derriere le texte
	h = smoothstep(-0.25, 1.25, h); // borne entre 0 et 1 sans angle vif
	return vec3(h, h + ecart * trou * b.x + nuance * (m.y - 0.5), 0.0);
}

// LE FOND. p : point de l'ecran, centre en (0, 0), haut en y = 1, bas en y = -1
// cadre : (largeur / hauteur, 1). temps : en secondes. doigt : la souris, dans les memes unites que p
// choisi : le bouton choisi (centre, puis demi-taille). jeu : (sa presence, secondes depuis le choix, transition de 0 a 1)
vec4 fond(vec2 p, vec2 cadre, float temps, vec2 doigt, vec4 choisi, vec3 jeu) {
	float t = temps * vitesse;

	// --- Ecran bombe
	vec2 vitre = p / cadre;
	p *= (1.0 + 0.2 * bombe * dot(vitre, vitre)) / (1.0 + 0.2 * bombe);
	float pixel = abs(dFdy(p.y)); // hauteur d'un pixel

	// --- Decoupe : tous les points d'une meme piece regardent le centre de la piece
	vec2 ecran = p;
	vec4 morceau = piece(0.5 * decoupe_nombre * p + 0.0013); // le petit decalage evite qu'un pixel tombe pile entre deux pieces
	p = 2.0 / decoupe_nombre * morceau.xy;
	vec3 m = motif(p, cadre, t, doigt, choisi, jeu);
	float h = m.x;
	float flou = 0.0;
	float x = etage(m.y);
	vec3 couleur = rampe(x, flou);

	// --- Lueur du bouton choisi
	couleur = 1.0 - (1.0 - clamp(couleur, 0.0, 1.0)) * (1.0 - bouton_lueur * jeu.x * presence(p, choisi) * couleur_bouton);

	// --- Finitions
	couleur *= 1.0 - vignette * smoothstep(1.0 - 0.95 * vignette_taille, 1.5, length(p / cadre));
	// tramage : seulement les cinq couleurs de la palette
	vec2 point_t = floor(morceau.xy);
	float seuil = seuils(point_t);
	couleur = mix(couleur, stricte(clamp(couleur, 0.0, 1.0), mix(0.5, seuil, tramage_etendue)), tramage_force);
	couleur *= 1.0 - 0.75 * balayage * (0.5 + 0.5 * cos(3.14159265 * balayage_nombre * ecran.y)) * (1.0 - smoothstep(0.5, 0.9, balayage_nombre * pixel)); // lignes de l'ecran
	vec2 coin = ecran / cadre;
	coin *= coin;
	coin *= coin * coin * coin;
	couleur *= 1.0 - min(1.0, 8.0 * bombe) * smoothstep(0.75, 1.0, coin.x + coin.y); // les coins ronds du tube

	// --- Menu toujours lisible : derriere le texte, la clarte est bornee pour garder un contraste d'au moins 4,5
	float zone_l = lecture_force * dans_cadre(ecran, cadre_texte, lecture_marge);
	vec3 lum = pow(clamp(couleur, 0.0, 1.0), vec3(2.2, 2.2, 2.2));
	float clarte_l = dot(lum, vec3(0.2126, 0.7152, 0.0722));
	lum *= mix(1.0, 1.0 / (1.0 + clarte_l / 0.19), zone_l);
	couleur = pow(lum, vec3(0.4545455, 0.4545455, 0.4545455));

	// --- Transition : jeu.z va de 0 a 1. ordre dit quand chaque point s'en va, de 0 (le premier) a 1 (le dernier)
	float ordre = h;
	float flanc = 0.012 + 0.6 * sortie_bord;
	float front = jeu.z * (1.0 + flanc);
	couleur = mix(couleur, couleur_sortie_bord, smoothstep(ordre - 0.3 * sortie_lisere, ordre, front) * smoothstep(0.0, 0.15, jeu.z));
	float couvert = smoothstep(ordre, ordre + flanc, front);
	couleur = mix(couleur, couleur_sortie, couvert);
	float poussiere = hasard(floor(ecran / abs(dFdy(ecran.y))) + 61.0 * floor(fract(temps * 0.1) * 120.0)) - 0.5;
	couleur += (0.005 + 0.22 * grain) * poussiere;
	return vec4(clamp(couleur, 0.0, 1.0), 1.0);
}

void main() {
	vec2 p = (2.0 * gl_FragCoord.xy - taille) / taille.y;
	sortie = fond(p, vec2(taille.x / taille.y, 1.0), temps, pointeur, bouton, moment);
}`;

const SOMMETS = `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID % 2, gl_VertexID / 2) * 4.0 - 1.0, 0.0, 1.0); }`;

// Les réglages, tous modifiables, même pendant le jeu : fond.regler({ vitesse: 1.2, couleur_1: '#102030' })
const REGLAGES = {
	couleur_1: '#0b0806', // Couleur 1
	couleur_2: '#241812', // Couleur 2
	couleur_3: '#4a3626', // Couleur 3
	couleur_4: '#d9661f', // Couleur 4
	couleur_5: '#ffd27a', // Couleur 5
	couleur_bouton: '#ffd27a', // Couleur de la lueur
	couleur_sortie: '#0b0806', // Couleur de fin
	couleur_sortie_bord: '#ffb347', // Couleur du bord
	dosage: 0.75, // Part de B, de 0 à 1
	bord: 0.5, // Douceur du bord, de 0 à 1
	ecart: 0.9, // Écart de couleur, de -1 à 1
	a_taille: 1.3, // Taille du motif, de 0.2 à 5
	a_vitesse: 1, // Vitesse propre, de 0 à 3
	a_graine: 0, // Tirage, de 0 à 50
	a_deformation: 0.6, // Déformation, de 0 à 1.6
	a_rugosite: 0.45, // Rugosité, de 0.15 à 0.8
	a_veines: 0.4, // Veines, de 0 à 1
	a_details: 2, // Détails, de 1 à 6
	b_taille: 1.2, // Taille du motif, de 0.2 à 5
	b_vitesse: 1, // Vitesse propre, de 0 à 3
	b_graine: 0, // Tirage, de 0 à 50
	b_remous: 0.8, // Coups de cuillère, de 0 à 2
	b_mousse: 0.4, // Mousse, de 0.1 à 0.75
	b_filets: 0.8, // Filets de lait, de 0 à 1
	b_tours: 4, // Tours, de 1 à 7
	zoom: 1, // Zoom, de 0.25 à 4
	vitesse: 0.3, // Vitesse générale, de 0 à 3
	contraste: 1.2, // Contraste, de 0.1 à 4
	equilibre: -0.25, // Équilibre sombre ou clair, de -1 à 1
	aplats: 0.15, // Aplats, de 0 à 1
	nuance: 0.1, // Nuances, de 0 à 1.5
	vignette: 0.65, // Bords assombris, de 0 à 1
	vignette_taille: 0.65, // Étendue des bords, de 0 à 1
	grain: 0.12, // Grain, de 0 à 1
	decoupe_nombre: 120, // Pièces dans la hauteur, de 4 à 400
	tramage_force: 1, // Palette stricte, de 0 à 1
	tramage_etendue: 0.8, // Mélange point par point, de 0 à 1
	balayage: 0.3, // Lignes de l’écran, de 0 à 1
	balayage_nombre: 240, // Nombre de lignes, de 60 à 480
	bombe: 0.12, // Écran bombé, de 0 à 1
	bouton_lueur: 0.6, // Lueur, de 0 à 1
	bouton_portee: 0.3, // Portée, de 0.05 à 1.2
	sortie_bord: 0.05, // Douceur du front, de 0 à 1
	sortie_lisere: 0.3, // Bord lumineux, de 0 à 1
	sortie_elan: 0.4, // Élan vers le bouton, de 0 à 1
	lecture_force: 0.85, // Force, de 0 à 1
	lecture_calme: 0.3, // Calmer le motif, de 0 à 1
	lecture_marge: 0.45, // Étendue autour du texte, de 0.02 à 1
};

// Où en sont le bouton choisi et la transition ? zone() rend le rectangle du fond à l'écran. allure = { souplesse : rapidité à suivre, duree : secondes de transition }
function creerJeu(zone, allure) {
	const bouton = [0, 0, 0.3, 0.08], moment = [0, 100, 0];
	let choisi = null, selecteur = '', sens = 0, avance = 0, fini = null;
	const mesurer = () => {
		const z = zone(), b = choisi.getBoundingClientRect ? choisi.getBoundingClientRect() : { left: choisi.x, top: choisi.y, width: choisi.largeur, height: choisi.hauteur };
		return [(2 * (b.left - z.left) + b.width - z.width) / z.height, (z.height - 2 * (b.top - z.top) - b.height) / z.height, b.width / z.height, b.height / z.height];
	};
	const jeu = {
		bouton, moment,
		// Un élément de la page, ou { x, y, largeur, hauteur } en pixels, ou rien
		choisir(quoi) {
			if (quoi === choisi || (quoi && choisi && 'largeur' in quoi && quoi.x === choisi.x && quoi.y === choisi.y)) return;
			choisi = quoi || null;
			if (!choisi) return;
			if (moment[0] < 0.05) mesurer().forEach((v, i) => { bouton[i] = v; });
			moment[1] = 0;
		},
		// suivre('button') : le bouton survolé, ou choisi au clavier, est suivi tout seul
		suivre(quels) {
			if (!selecteur) for (const e of ['pointerover', 'focusin']) document.addEventListener(e, regarder);
			selecteur = quels;
		},
		jouer() { return partir(1); },
		revenir() { return partir(-1); },
		avancer(secondes) {
			const k = 1 - Math.exp(-allure.souplesse * secondes);
			if (choisi) mesurer().forEach((v, i) => { bouton[i] += (v - bouton[i]) * k; });
			moment[0] += ((choisi ? 1 : 0) - moment[0]) * k;
			moment[1] = Math.min(100, moment[1] + secondes);
			if (!sens) return;
			avance = Math.min(1, Math.max(0, avance + sens * secondes / allure.duree));
			moment[2] = avance * avance * (3 - 2 * avance);
			if (avance === (sens > 0 ? 1 : 0)) { sens = 0; fini(); }
		},
		detruire() { for (const e of ['pointerover', 'focusin']) document.removeEventListener(e, regarder); },
	};
	const partir = vers => new Promise(ok => { sens = vers; fini = ok; });
	function regarder(e) {
		const b = e.target.closest && e.target.closest(selecteur), actif = document.activeElement;
		if (b) jeu.choisir(b);
		else if (e.type === 'pointerover') jeu.choisir(actif && actif.matches(selecteur) ? actif : null);
	}
	return jeu;
}

// Ce qui change d'un écran du menu à l'autre
const ECRANS = {
	titre: { zoom: 1, vitesse: 0.3, contraste: 1.2, couleur_1: '#0b0806', couleur_2: '#241812', couleur_3: '#4a3626', couleur_4: '#d9661f', couleur_5: '#ffd27a' },
	options: { zoom: 1.4, vitesse: 0.14, contraste: 0.96, couleur_1: '#090705', couleur_2: '#1f140f', couleur_3: '#3f2e20', couleur_4: '#b8571a', couleur_5: '#d9b368' },
	pause: { zoom: 1, vitesse: 0.06, contraste: 1.2, couleur_1: '#050505', couleur_2: '#11100f', couleur_3: '#242321', couleur_4: '#554b44', couleur_5: '#848078' },
	defaite: { zoom: 1, vitesse: 0.38, contraste: 1.62, couleur_1: '#0a0303', couleur_2: '#1f0908', couleur_3: '#421411', couleur_4: '#992920', couleur_5: '#f1493e' },
};

function creerCadres(zone, noms) {
	const envoie = {}, vises = {}, cibles = {};
	let attente = 0;
	const mesurer = quoi => {
		const z = zone(), l = typeof quoi === 'string' ? [...document.querySelectorAll(quoi)] : [quoi].flat();
		const r = l.map(e => e.getBoundingClientRect ? e.getBoundingClientRect() : { left: e.x, top: e.y, right: e.x + e.largeur, bottom: e.y + e.hauteur, width: e.largeur }).filter(b => b.width > 0);
		if (!r.length || !z.height) return null;
		const g = Math.min(...r.map(b => b.left)) - z.left, d = Math.max(...r.map(b => b.right)) - z.left, h = Math.min(...r.map(b => b.top)) - z.top, b = Math.max(...r.map(b => b.bottom)) - z.top;
		return [(g + d - z.width) / z.height, 1 - (h + b) / z.height, (d - g) / z.height, (b - h) / z.height];
	};
	for (const n of noms) envoie[n] = [0, 50, 0.3, 0.1]; // loin de l'écran tant qu'on n'a rien montré
	return {
		envoie,
		// quoi : un sélecteur ('h1'), un élément, une liste d'éléments, ou { x, y, largeur, hauteur } en pixels
		poser(nom, quoi) {
			vises[nom] = quoi;
			cibles[nom] = quoi && mesurer(quoi);
			envoie[nom].splice(0, 4, ...(cibles[nom] || [0, 50, 0.3, 0.1]));
		},
		avancer(secondes) {
			if ((attente -= secondes) <= 0) { attente = 0.25; for (const n of noms) if (vises[n]) cibles[n] = mesurer(vises[n]); }
			const k = 1 - Math.exp(-10 * secondes);
			for (const n of noms) if (cibles[n]) cibles[n].forEach((v, i) => { envoie[n][i] += (v - envoie[n][i]) * k; });
		},
	};
}

function creerEcrans(ecrans, regler) {
	const lis = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)), depart = Object.keys(ecrans)[0];
	let ici = { ...ecrans[depart] }, de = ici, vers = ici, u = 1, secondes_v = 1, fini = null;
	return {
		envoie: {},
		get glisse() { return u < 1; },
		// Le fond glisse vers cet écran. Se termine quand il y est
		aller(nom, secondes = 1.2) {
			if (!ecrans[nom]) throw new Error('Écran inconnu : ' + nom);
			if (fini) fini();
			de = ici; vers = ecrans[nom]; u = 0; secondes_v = Math.max(0.001, secondes);
			return new Promise(ok => { fini = ok; });
		},
		avancer(secondes) {
			if (u >= 1) return;
			u = Math.min(1, u + secondes / secondes_v);
			const f = u * u * (3 - 2 * u), n = {};
			for (const k in vers) {
				if (typeof vers[k] === 'string') { const a = lis(de[k]), b = lis(vers[k]); n[k] = '#' + a.map((v, i) => Math.round(v + (b[i] - v) * f).toString(16).padStart(2, '0')).join(''); }
				else n[k] = de[k] + (vers[k] - de[k]) * f;
			}
			ici = n;
			regler(n);
			if (u === 1 && fini) { fini(); fini = null; }
		},
	};
}

// creerFond() pose le fond derrière toute la page. creerFond(monCanvas) le dessine dans ce canvas.
// Options : finesse (1 = tous les pixels, 0.5 = quatre fois moins de travail), reglages
function creerFond(toile, options = {}) {
	const aMoi = !toile;
	if (aMoi) {
		toile = document.createElement('canvas');
		toile.setAttribute('aria-hidden', 'true');
		toile.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:-1;pointer-events:none';
		document.body.prepend(toile);
	}
	const gl = toile.getContext('webgl2', { alpha: false, antialias: false, depth: false });
	if (!gl) { // appareil sans WebGL 2 : un simple dégradé
		toile.style.background = 'linear-gradient(160deg, #0b0806, #241812, #4a3626)';
		return { regler() {}, pause() {}, reprendre() {}, detruire() { if (aMoi) toile.remove(); }, choisir() {}, suivre() {}, jouer: async () => {}, revenir: async () => {}, texte: async () => {}, ecran: async () => {} };
	}
	const calme = matchMedia('(prefers-reduced-motion: reduce)');
	const reglages = { ...REGLAGES, ...options.reglages };
	let finesse = options.finesse || 1, places = {}, programme, image = 0, avant = 0, temps = 0, chemin = 0, enPause = false, perdu = false;
	let essais = [], precedent = 0, fige = false;
	const pointeur = [100, 100];
	const jeu = creerJeu(() => toile.getBoundingClientRect(), { souplesse: 9, duree: 1.4 });
	const cadres = creerCadres(() => toile.getBoundingClientRect(), ['cadre_texte']);
	const ecrans = creerEcrans(ECRANS, regler);
	const hotes = [cadres, ecrans]; // chacun nourrit le shader à sa façon

	function preparer() {
		programme = gl.createProgram();
		for (const [type, source] of [[gl.VERTEX_SHADER, SOMMETS], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
			const morceau = gl.createShader(type);
			gl.shaderSource(morceau, source);
			gl.compileShader(morceau);
			gl.attachShader(programme, morceau);
			if (!gl.getShaderParameter(morceau, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(morceau));
		}
		gl.linkProgram(programme);
		gl.useProgram(programme);
		places = {};
		regler(reglages);
	}
	const place = nom => nom in places ? places[nom] : (places[nom] = gl.getUniformLocation(programme, nom));
	function regler(nouveaux) {
		Object.assign(reglages, nouveaux);
		for (const nom in nouveaux) {
			const v = nouveaux[nom];
			if (typeof v === 'string') gl.uniform3f(place(nom), ...[1, 3, 5].map(i => parseInt(v.slice(i, i + 2), 16) / 255));
			else gl.uniform1f(place(nom), v);
		}
		if (enPause || calme.matches) dessiner();
	}
	function dessiner() {
		const serre = Math.min(devicePixelRatio || 1, 2) * finesse;
		const l = Math.max(2, Math.round(toile.clientWidth * serre)), h = Math.max(2, Math.round(toile.clientHeight * serre));
		if (toile.width !== l || toile.height !== h) { toile.width = l; toile.height = h; }
		gl.viewport(0, 0, l, h);
		gl.uniform2f(place('taille'), l, h);
		gl.uniform2f(place('pointeur'), pointeur[0], pointeur[1]);
		gl.uniform1f(place('temps'), temps);
		gl.uniform4fv(place('bouton'), jeu.bouton);
		gl.uniform3fv(place('moment'), jeu.moment);
		for (const h of hotes) for (const nom in h.envoie) gl[h.envoie[nom].length === 3 ? 'uniform3fv' : 'uniform4fv'](place(nom), h.envoie[nom]);
		gl.drawArrays(gl.TRIANGLES, 0, 3);
	}
	// Trop lent ? On dessine moins de pixels, sauf si cela n'aide pas (téléphone en économie d'énergie, par exemple)
	function mesurer(ecart) {
		if (fige || ecart > 0.25) return;
		essais.push(ecart);
		if (essais.length < 45) return;
		const moyenne = essais.reduce((a, b) => a + b) / essais.length;
		essais = [];
		if (precedent && moyenne > precedent * 0.92) { finesse /= 0.75; fige = true; return; }
		if (moyenne > 0.024 && finesse > 0.4) { precedent = moyenne; finesse *= 0.75; } else fige = true;
	}
	function boucle(instant) {
		image = requestAnimationFrame(boucle);
		if (perdu) return;
		const ecart = avant ? (instant - avant) / 1000 : 0;
		avant = instant;
		mesurer(ecart);
		for (const h of hotes) h.avancer(Math.min(ecart, 0.1));
		chemin += Math.min(ecart, 0.1) * reglages.vitesse; // la vitesse change d'un écran à l'autre, sans que l'image saute
		temps = chemin / reglages.vitesse;
		jeu.avancer(Math.min(ecart, 0.1));
		dessiner();
	}
	const lancer = () => { cancelAnimationFrame(image); avant = 0; if (calme.matches || enPause) dessiner(); else image = requestAnimationFrame(boucle); };
	// Sans animation (en pause, ou si l'appareil demande moins de mouvement) : on va droit au résultat
	const sauter = suite => { if (calme.matches || enPause) { jeu.avancer(100); for (const h of hotes) h.avancer(100); dessiner(); } return suite; };
	if (calme.matches) for (const e of ['pointerover', 'focusin']) document.addEventListener(e, sauter);
	const surPerte = e => { e.preventDefault(); perdu = true; };
	const surRetour = () => { perdu = false; preparer(); lancer(); };
	const surTaille = new ResizeObserver(() => { if (calme.matches || enPause) dessiner(); });
	toile.addEventListener('webglcontextlost', surPerte);
	toile.addEventListener('webglcontextrestored', surRetour);
	calme.addEventListener('change', lancer);
	preparer();
	surTaille.observe(toile);
	lancer();
	return {
		toile, regler,
		choisir(quoi) { sauter(jeu.choisir(quoi)); }, // un élément, ou { x, y, largeur, hauteur }, ou rien
		suivre: jeu.suivre, // suivre('button') : le fond réagit tout seul au bouton choisi
		jouer: () => sauter(jeu.jouer()), // la transition : await fond.jouer(), puis lance ton jeu
		revenir: () => sauter(jeu.revenir()), // la transition à l'envers
		texte: (quoi) => sauter(cadres.poser('cadre_texte', quoi)), // texte('h1, button') : le fond reste lisible derrière eux
		ecran: (nom, secondes) => sauter(ecrans.aller(nom, secondes)), // ecran('options') : le fond glisse vers cet écran. Il y a : titre, options, pause, defaite
		pause() { enPause = true; lancer(); },
		reprendre() { enPause = false; lancer(); },
		detruire() {
			cancelAnimationFrame(image);
			surTaille.disconnect();
			jeu.detruire();
			for (const e of ['pointerover', 'focusin']) document.removeEventListener(e, sauter);
			for (const h of hotes) if (h.detruire) h.detruire();
			calme.removeEventListener('change', lancer);
			toile.removeEventListener('webglcontextlost', surPerte);
			toile.removeEventListener('webglcontextrestored', surRetour);
			gl.deleteProgram(programme);
			if (aMoi) toile.remove();
		},
	};
}
export { creerFond, REGLAGES };
