// HDR screen videos. Chrome uploads an HDR video to WebGL as its raw signal:
// BT.2020 R'G'B' still encoded with HLG or PQ, not converted to sRGB. Read as
// sRGB, that looks grey and washed out. These patches decode it instead: undo
// the transfer curve, convert BT.2020 to BT.709 primaries, and roll highlights
// off so the screen sits like an SDR video, with HDR reference white (203 nits)
// at SDR white. `glidHdrMode`: 0 = SDR (unchanged), 1 = HLG, 2 = PQ.

export const SCREEN_COLOUR_GLSL = /* glsl */`
uniform int glidHdrMode;

// ITU-R BT.2100 HLG: inverse OETF, then the OOTF for a 1000-nit display (system gamma 1.2).
vec3 glidHlgToLinear( vec3 signal ) {
	const float a = 0.17883277;
	const float b = 0.28466892;
	const float c = 0.55991073;
	vec3 low = signal * signal / 3.0;
	vec3 high = ( exp( ( signal - c ) / a ) + b ) / 12.0;
	vec3 scene = mix( low, high, step( 0.5, signal ) );
	float luminance = dot( scene, vec3( 0.2627, 0.6780, 0.0593 ) );
	return scene * pow( max( luminance, 1e-6 ), 0.2 ) * ( 1000.0 / 203.0 );
}

// SMPTE ST 2084 (PQ) EOTF, in units of 203-nit reference white.
vec3 glidPqToLinear( vec3 signal ) {
	const float m1 = 0.1593017578125;
	const float m2 = 78.84375;
	const float c1 = 0.8359375;
	const float c2 = 18.8515625;
	const float c3 = 18.6875;
	vec3 p = pow( max( signal, 0.0 ), vec3( 1.0 / m2 ) );
	return pow( max( p - c1, 0.0 ) / ( c2 - c3 * p ), vec3( 1.0 / m1 ) ) * ( 10000.0 / 203.0 );
}

vec3 glidScreenColour( vec3 colour ) {
	if ( glidHdrMode == 0 ) return colour;
	vec3 linear = glidHdrMode == 1 ? glidHlgToLinear( colour ) : glidPqToLinear( colour );
	// BT.2020 to BT.709 primaries (linear light), as columns.
	const mat3 bt2020To709 = mat3(
		1.6605, -0.1246, -0.0182,
		-0.5876, 1.1329, -0.1006,
		-0.0728, -0.0083, 1.1187
	);
	linear = max( bt2020To709 * linear, 0.0 );
	// Soft shoulder above the knee, so highlights brighter than reference white approach 1 without clipping.
	const float knee = 0.8;
	float peak = max( max( linear.r, linear.g ), linear.b );
	if ( peak > knee ) {
		float over = peak - knee;
		linear *= ( knee + ( 1.0 - knee ) * over / ( over + 1.0 - knee ) ) / peak;
	}
	return linear;
}
`

// three.js's emissivemap_fragment chunk, with the screen colour decode added.
export const SCREEN_EMISSIVE_GLSL = /* glsl */`
#ifdef USE_EMISSIVEMAP
	vec4 emissiveColor = texture2D( emissiveMap, vEmissiveMapUv );
	#ifdef DECODE_VIDEO_TEXTURE_EMISSIVE
		emissiveColor = sRGBTransferEOTF( emissiveColor );
	#endif
	totalEmissiveRadiance *= glidScreenColour( emissiveColor.rgb );
#endif
`
