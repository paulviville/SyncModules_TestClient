import ModulesRegistry from "./SyncModules/Core/ModulesRegistry.js";
import "./SyncModules/index.js";

/**
 * Wire-format scenarios: for each module type, a fixed list of local changes made with sync = true.
 * Recording a scenario gives the exact payloads a peer sends. Recordings of the code before the
 * refactor are stored in tests/fixtures/wire.json and used as the compatibility reference with the
 * deployed server and clients.
 *
 * Scenarios only use the method names that existed before the refactor: keep them (or their
 * deprecated aliases) working, or the fixtures can't be replayed.
 */

export const REGISTRY_UUID = "00000000-0000-0000-0000-000000000000";

/**
 * Deterministic UUID for scenario modules and sub-objects.
 * @param {number} n
 * @returns {string}
 */
export function fixedUUID ( n ) {
	return `00000000-0000-4000-8000-${ n.toString( ).padStart( 12, "0" ) }`;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const MATRIX = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1 ];

/**
 * Runs fn with Date.now( ) fixed, so steps that stamp the time record deterministic payloads.
 * @param {number} now - ms
 * @param {( ) => *} fn
 * @returns {*} fn result
 */
function atTime ( now, fn ) {
	const dateNow = Date.now;
	Date.now = ( ) => now;
	try {
		return fn( );
	}
	finally {
		Date.now = dateNow;
	}
}

/**
 * @typedef {Object} ScenarioStep
 * @property {string} name
 * @property {( module: Object, registry: ModulesRegistry ) => void} run - performs one synced change
 */

/**
 * @typedef {Object} Scenario
 * @property {string} type - module type
 * @property {Array<{ type: string, UUID: string }>} [extraModules] - added before the module ( not recorded )
 * @property {string[]} [replies] - commands a receiver sends on purpose ( PingModule answers PING with PONG )
 * @property {ScenarioStep[]} steps
 */

/** @type {Scenario[]} */
export const scenarios = [
	{ type: "ModuleCore", steps: [
		{ name: "setLabel", run: ( m ) => m.setLabel( "core label", true ) },
	] },
	{ type: "ScalarModule", steps: [
		{ name: "updateValue", run: ( m ) => m.updateValue( 3.5, true ) },
		{ name: "setLabel", run: ( m ) => m.setLabel( "scalar label", true ) },
	] },
	{ type: "Vector3Module", steps: [
		{ name: "updateVector", run: ( m ) => m.updateVector( [ 1, 2, 3 ], true ) },
	] },
	{ type: "TextModule", steps: [
		{ name: "updateText", run: ( m ) => m.updateText( "hello", true ) },
	] },
	{ type: "TriggerModule", steps: [
		{ name: "trigger", run: ( m ) => m.trigger( true ) },
	] },
	{ type: "SwitchModule", steps: [
		{ name: "toggle", run: ( m ) => m.toggle( true, true ) },
	] },
	{ type: "TransformModule", steps: [
		{ name: "updateTransform", run: ( m ) => m.updateTransform( {
			translation: [ 1, 2, 3 ], rotation: [ 0, 0, 0.5, 0.5 ], scale: [ 2, 2, 2 ],
		}, true ) },
	] },
	{ type: "CameraModule", steps: [
		{ name: "updateTransform", run: ( m ) => m.updateTransform( { translation: [ 0, 1, 5 ] }, true ) },
		{ name: "updateCamera", run: ( m ) => m.updateCamera( { fov: 60, aspect: 1.5, near: 0.5, far: 100 }, true ) },
	] },
	{ type: "TextLogModule", steps: [
		{ name: "addText first", run: ( m ) => m.addText( "first", true ) },
		{ name: "addText second", run: ( m ) => m.addText( "second", true ) },
		{ name: "updateText", run: ( m ) => m.updateText( { UUID: m.textLogs[ 0 ].UUID, text: "first edited" }, true ) },
		{ name: "removeText", run: ( m ) => m.removeText( { UUID: m.textLogs[ 1 ].UUID }, true ) },
		{ name: "addText third", run: ( m ) => m.addText( "third", true ) },
	] },
	{ type: "TextLogModule", name: "TextLogModule clear", steps: [
		{ name: "addText", run: ( m ) => m.addText( "cleared", true ) },
		{ name: "clear", run: ( m ) => m.clear( true ) },
	] },
	{ type: "LineModule", steps: [
		{ name: "updateLine", run: ( m ) => m.updateLine( { origin: [ 1, 2, 3 ], end: [ 4, 5, 6 ] }, true ) },
	] },
	{ type: "AmbientLightModule", steps: [
		{ name: "setColor", run: ( m ) => m.setColor( [ 0.5, 0.25, 1 ], true ) },
		{ name: "setIntensity", run: ( m ) => m.setIntensity( 2, true ) },
	] },
	{ type: "PointLightModule", steps: [
		{ name: "updateTransform", run: ( m ) => m.updateTransform( { translation: [ 1, 1, 1 ] }, true ) },
		{ name: "setColor", run: ( m ) => m.setColor( [ 1, 0.5, 0 ], true ) },
		{ name: "setIntensity", run: ( m ) => m.setIntensity( 3, true ) },
		{ name: "setDistance", run: ( m ) => m.setDistance( 10, true ) },
		{ name: "setDecay", run: ( m ) => m.setDecay( 1, true ) },
	] },
	{ type: "SpotLightModule", steps: [
		{ name: "setDistance", run: ( m ) => m.setDistance( 20, true ) },
		{ name: "setPenumbra", run: ( m ) => m.setPenumbra( 0.5, true ) },
		{ name: "setAngle", run: ( m ) => m.setAngle( 0.25, true ) },
	] },
	{ type: "DirectionalLightModule", steps: [
		{ name: "setTarget", run: ( m ) => m.setTarget( [ 1, 0, 0 ], true ) },
		{ name: "setIntensity", run: ( m ) => m.setIntensity( 0.5, true ) },
	] },
	{ type: "ObjectModule", extraModules: [ { type: "ObjectModule", UUID: fixedUUID( 900 ) } ], steps: [
		{ name: "updateTransform", run: ( m ) => m.updateTransform( { translation: [ 0, 2, 0 ] }, true ) },
		{ name: "addChildren", run: ( m ) => m.addChildren( [ fixedUUID( 900 ) ], true ) },
		{ name: "removeChildren", run: ( m ) => m.removeChildren( [ fixedUUID( 900 ) ], true ) },
		{ name: "addChildren again", run: ( m ) => m.addChildren( [ fixedUUID( 900 ) ], true ) },
	] },
	{ type: "OPrimitiveModule", steps: [
		{ name: "setPrimitive", run: ( m ) => m.setPrimitive( "Cube", true ) },
		{ name: "setColor", run: ( m ) => m.setColor( [ 1, 0, 0, 1 ], true ) },
	] },
	{ type: "MeshModule", steps: [
		{ name: "setData", run: ( m ) => m.setData( { positions: [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ], indices: [ 0, 1, 2 ] }, true ) },
	] },
	{ type: "DisplaysModule", extraModules: [ { type: "OCameraModule", UUID: fixedUUID( 902 ) } ], steps: [
		{ name: "setId", run: ( m ) => m.setId( "display", true ) },
		{ name: "setGeometries", run: ( m ) => m.setGeometries( [
			{ label: "display", corners: [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ], [ 1, 1, 0 ] ] },
		], true ) },
		{ name: "setEye", run: ( m ) => m.setEye( [ 0.5, 0.5, 1 ], true ) },
		{ name: "attachCamera", run: ( m ) => m.attachCamera( 0, fixedUUID( 902 ), true ) },
		{ name: "detachCamera", run: ( m ) => m.detachCamera( 0, true ) },
	] },
	{ type: "OCameraModule", steps: [
		{ name: "updateCamera", run: ( m ) => m.updateCamera( { fov: 60, aspect: 2, near: 0.5, far: 100 }, true ) },
		{ name: "updateMatrix", run: ( m ) => m.updateMatrix( { view: MATRIX, projection: MATRIX }, true ) },
	] },
	{ type: "ImageModule", steps: [
		{ name: "setImage", run: ( m ) => m.setImage( "data:image/png;base64,AAAA", true ) },
	] },
	{ type: "Image360Module", steps: [
		{ name: "setImage", run: ( m ) => m.setImage( "data:image/png;base64,BBBB", true ) },
	] },

	/// Legacy modules
	{ type: "FileModule", steps: [
		{ name: "updateFile", run: ( m ) => m.updateFile( { name: "a.txt", type: "text/plain", data: "abc" }, true ) },
	] },
	{ type: "PointsModule", steps: [
		{ name: "addPoints", run: ( m ) => m.addPoints( [ { UUID: fixedUUID( 910 ), position: [ 1, 2, 3 ] }, { UUID: fixedUUID( 911 ), position: [ 4, 5, 6 ] } ], true ) },
		{ name: "updatePoints", run: ( m ) => m.updatePoints( [ { UUID: fixedUUID( 910 ), position: [ 7, 8, 9 ] } ], true ) },
		{ name: "removePoints", run: ( m ) => m.removePoints( [ { UUID: fixedUUID( 911 ) } ], true ) },
	] },
	{ type: "PointsModule", name: "PointsModule clear", steps: [
		{ name: "addPoints", run: ( m ) => m.addPoints( [ { UUID: fixedUUID( 912 ), position: [ 1, 2, 3 ] } ], true ) },
		{ name: "clear", run: ( m ) => m.clear( true ) },
	] },
	{ type: "BezierCurveModule", steps: [
		{ name: "addPoints", run: ( m ) => m.addPoints( [ { UUID: fixedUUID( 920 ), position: [ 0, 0, 0 ] }, { UUID: fixedUUID( 921 ), position: [ 1, 1, 0 ] } ], true ) },
	] },
	{ type: "BezierPatchModule", steps: [
		{ name: "addPoints", run: ( m ) => m.addPoints( [ { UUID: fixedUUID( 930 ), position: [ 0, 0, 0 ] } ], true ) },
	] },
	{ type: "PrimitiveModule", steps: [
		{ name: "updatePrimitive", run: ( m ) => m.updatePrimitive( "Cube", true ) },
		{ name: "updateColor", run: ( m ) => m.updateColor( [ 0, 1, 0, 1 ], true ) },
	] },
	{ type: "SkeletonModule", steps: [
		{ name: "setBones", run: ( m ) => m.setBones( [ { UUID: fixedUUID( 940 ), parent: REGISTRY_UUID }, { UUID: fixedUUID( 941 ), parent: fixedUUID( 940 ) } ], true ) },
		{ name: "setTransforms", run: ( m ) => m.setTransforms( [ { UUID: fixedUUID( 941 ), transform: { translation: [ 1, 0, 0 ] } } ], true ) },
	] },
	{ type: "NoteModule", steps: [
		{ name: "updateText", run: ( m ) => m.updateText( "first line\nsecond line", true ) },
		{ name: "updateTransform", run: ( m ) => m.updateTransform( { translation: [ 0, 1, 0 ] }, true ) },
	] },
	{ type: "PingModule", replies: [ "PONG" ], steps: [
		{ name: "ping", run: ( m ) => atTime( 1000, ( ) => m.ping( true ) ) },
		{ name: "pong", run: ( m ) => atTime( 1010, ( ) => m.pong( { pingTime: 1000, pinger: fixedUUID( 970 ) }, true ) ) },
	] },
	{ type: "AvatarModule", extraModules: [
		{ type: "ObjectModule", UUID: fixedUUID( 960 ) },
		{ type: "ObjectModule", UUID: fixedUUID( 961 ) },
		{ type: "ObjectModule", UUID: fixedUUID( 962 ) },
	], steps: [
		{ name: "setParts", run: ( m ) => m.setParts( { head: fixedUUID( 960 ), left: fixedUUID( 961 ), chest: fixedUUID( 962 ) }, true ) },
		{ name: "setTracked", run: ( m ) => m.setTracked( { left: true }, true ) },
		{ name: "updatePose", run: ( m ) => m.updatePose( { head: { translation: [ 0, 1.6, 0 ], rotation: [ 0, 0, 0, 1 ] }, left: null }, true ) },
	] },
	{ type: "AudioModule", steps: [
		{ name: "setData", run: ( m ) => m.setData( { name: "a.ogg", type: "audio/ogg", data: "data:audio/ogg;base64,AAAA", duration: 10 }, true ) },
		{ name: "setLoop", run: ( m ) => m.setLoop( true, true ) },
		{ name: "setVolume", run: ( m ) => m.setVolume( 0.5, true ) },
		{ name: "setPlayback", run: ( m ) => m.setPlayback( { playing: true, offset: 2, startTime: 1000 }, true ) },
		{ name: "play false", run: ( m ) => atTime( 4000, ( ) => m.play( false, true ) ) },
		{ name: "play", run: ( m ) => atTime( 5000, ( ) => m.play( true, true ) ) },
		{ name: "stop", run: ( m ) => m.stop( true ) },
	] },
	{ type: "GLTFModule", steps: [
		{ name: "setNodesMap", run: ( m ) => m.setNodesMap( [ { nodeId: 0, nodeUUID: fixedUUID( 950 ) } ], true ) },
		{ name: "setLock", run: ( m ) => m.setLock( true, true ) },
	] },
];

/**
 * Scenario display name ( unique ).
 * @param {Scenario} scenario
 * @returns {string}
 */
export function scenarioName ( scenario ) {
	return scenario.name ?? scenario.type;
}

/**
 * UUID of the module under test for a scenario.
 * @param {Scenario} scenario
 * @returns {string}
 */
export function scenarioModuleUUID ( scenario ) {
	/// derived from the name so adding / reordering scenarios doesn't change recorded UUIDs
	let hash = 0;
	for ( const char of scenarioName( scenario ) ) {
		hash = ( hash * 31 + char.charCodeAt( 0 ) ) % 1e12;
	}
	return fixedUUID( hash );
}

/**
 * Returns a JSON copy of payloads without timestamps, random UUIDs replaced by stable tokens
 * ( "<uuid:0>", "<uuid:1>", ... in order of appearance ). Fixed UUIDs are kept.
 * @param {Object[]} payloads
 * @param {Map<string, string>} tokens - shared across a scenario
 * @returns {Object[]}
 */
export function normalize ( payloads, tokens ) {
	const replace = ( value ) => {
		if ( typeof value == "string" && UUID_PATTERN.test( value ) && !value.startsWith( "00000000-0000-" ) ) {
			if ( !tokens.has( value ) ) {
				tokens.set( value, `<uuid:${ tokens.size }>` );
			}
			return tokens.get( value );
		}
		if ( Array.isArray( value ) ) {
			return value.map( replace );
		}
		if ( value !== null && typeof value == "object" ) {
			const copy = { };
			for ( const key of Object.keys( value ) ) {
				copy[ key ] = replace( value[ key ] );
			}
			return copy;
		}
		return value;
	};

	return JSON.parse( JSON.stringify( payloads ) ).map( payload => {
		const { timestamp, ...rest } = payload;
		return replace( rest );
	} );
}

/**
 * @typedef {Object} RecordedStep
 * @property {string} step
 * @property {Object[]} payloads - normalized
 * @property {string} [error] - message if the step threw
 */

/**
 * Runs a scenario on a fresh registry and records every payload, step by step:
 * "add" ( ADD_MODULE ), each scenario step, "state" ( outputState ), "remove" ( REMOVE_MODULE ).
 * @param {Scenario} scenario
 * @returns {RecordedStep[]}
 */
export function recordScenario ( scenario ) {
	let outputs = [ ];
	const registry = new ModulesRegistry( ( payload ) => outputs.push( payload ) );
	const tokens = new Map( );
	const UUID = scenarioModuleUUID( scenario );

	for ( const { type, UUID: extraUUID } of scenario.extraModules ?? [ ] ) {
		registry.addModule( type, extraUUID );
	}

	const recorded = [ ];
	const record = ( step, fn ) => {
		outputs = [ ];
		let error;
		try {
			const extra = fn( );
			if ( extra ) {
				outputs.push( extra );
			}
		} catch ( e ) {
			error = `${ e?.name }: ${ e?.message }`;
		}
		const entry = { step, payloads: normalize( outputs, tokens ) };
		if ( error ) {
			entry.error = error;
		}
		recorded.push( entry );
	};

	let module;
	record( "add", ( ) => { module = registry.addModule( scenario.type, UUID, true ); } );
	for ( const step of scenario.steps ) {
		record( step.name, ( ) => step.run( module, registry ) );
	}
	record( "state", ( ) => module.outputState( ) );
	record( "remove", ( ) => registry.removeModule( UUID, true ) );

	return recorded;
}

/**
 * Records every scenario.
 * @returns {Object<string, RecordedStep[]>} scenario name -> steps
 */
export function recordAll ( ) {
	const fixtures = { };
	for ( const scenario of scenarios ) {
		fixtures[ scenarioName( scenario ) ] = recordScenario( scenario );
	}
	return fixtures;
}
