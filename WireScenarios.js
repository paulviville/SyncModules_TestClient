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
 * @property {string} call - module method performing one synced change
 * @property {Array} args - method arguments, JSON only. "<uuid:n>" strings stand for the n-th random UUID the
 * scenario sent ( same tokens as normalize )
 * @property {number} [now] - Date.now( ) value pinned while the step runs ( ms )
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
		{ name: "setLabel", call: "setLabel", args: [ "core label", true ] },
	] },
	{ type: "ScalarModule", name: "ModuleCore tags", steps: [
		{ name: "addTag a", call: "addTag", args: [ "a", true ] },
		{ name: "addTag b", call: "addTag", args: [ "b", true ] },
		{ name: "addTag a again", call: "addTag", args: [ "a", true ] },
		{ name: "removeTag a", call: "removeTag", args: [ "a", true ] },
		{ name: "removeTag x", call: "removeTag", args: [ "x", true ] },
		{ name: "addTag c", call: "addTag", args: [ "c", true ] },
	] },
	{ type: "ScalarModule", steps: [
		{ name: "updateValue", call: "updateValue", args: [ 3.5, true ] },
		{ name: "setLabel", call: "setLabel", args: [ "scalar label", true ] },
	] },
	{ type: "Vector3Module", steps: [
		{ name: "updateVector", call: "updateVector", args: [ [ 1, 2, 3 ], true ] },
	] },
	{ type: "TextModule", steps: [
		{ name: "updateText", call: "updateText", args: [ "hello", true ] },
	] },
	{ type: "TriggerModule", steps: [
		{ name: "trigger", call: "trigger", args: [ true ] },
	] },
	{ type: "SwitchModule", steps: [
		{ name: "toggle", call: "toggle", args: [ true, true ] },
	] },
	{ type: "TransformModule", steps: [
		{ name: "updateTransform", call: "updateTransform", args: [ {
			translation: [ 1, 2, 3 ], rotation: [ 0, 0, 0.5, 0.5 ], scale: [ 2, 2, 2 ],
		}, true ] },
	] },
	{ type: "CameraModule", steps: [
		{ name: "updateTransform", call: "updateTransform", args: [ { translation: [ 0, 1, 5 ] }, true ] },
		{ name: "updateCamera", call: "updateCamera", args: [ { fov: 60, aspect: 1.5, near: 0.5, far: 100 }, true ] },
	] },
	{ type: "TextLogModule", steps: [
		{ name: "addText first", call: "addText", args: [ "first", true ] },
		{ name: "addText second", call: "addText", args: [ "second", true ] },
		{ name: "updateText", call: "updateText", args: [ { UUID: "<uuid:0>", text: "first edited" }, true ] },
		{ name: "removeText", call: "removeText", args: [ { UUID: "<uuid:2>" }, true ] },
		{ name: "addText third", call: "addText", args: [ "third", true ] },
	] },
	{ type: "TextLogModule", name: "TextLogModule clear", steps: [
		{ name: "addText", call: "addText", args: [ "cleared", true ] },
		{ name: "clear", call: "clear", args: [ true ] },
	] },
	{ type: "LineModule", steps: [
		{ name: "updateLine", call: "updateLine", args: [ { origin: [ 1, 2, 3 ], end: [ 4, 5, 6 ] }, true ] },
	] },
	{ type: "AmbientLightModule", steps: [
		{ name: "setColor", call: "setColor", args: [ [ 0.5, 0.25, 1 ], true ] },
		{ name: "setIntensity", call: "setIntensity", args: [ 2, true ] },
	] },
	{ type: "PointLightModule", steps: [
		{ name: "updateTransform", call: "updateTransform", args: [ { translation: [ 1, 1, 1 ] }, true ] },
		{ name: "setColor", call: "setColor", args: [ [ 1, 0.5, 0 ], true ] },
		{ name: "setIntensity", call: "setIntensity", args: [ 3, true ] },
		{ name: "setDistance", call: "setDistance", args: [ 10, true ] },
		{ name: "setDecay", call: "setDecay", args: [ 1, true ] },
	] },
	{ type: "SpotLightModule", steps: [
		{ name: "setDistance", call: "setDistance", args: [ 20, true ] },
		{ name: "setPenumbra", call: "setPenumbra", args: [ 0.5, true ] },
		{ name: "setAngle", call: "setAngle", args: [ 0.25, true ] },
	] },
	{ type: "DirectionalLightModule", steps: [
		{ name: "setTarget", call: "setTarget", args: [ [ 1, 0, 0 ], true ] },
		{ name: "setIntensity", call: "setIntensity", args: [ 0.5, true ] },
	] },
	{ type: "ObjectModule", extraModules: [ { type: "ObjectModule", UUID: fixedUUID( 900 ) } ], steps: [
		{ name: "updateTransform", call: "updateTransform", args: [ { translation: [ 0, 2, 0 ] }, true ] },
		{ name: "addChildren", call: "addChildren", args: [ [ fixedUUID( 900 ) ], true ] },
		{ name: "removeChildren", call: "removeChildren", args: [ [ fixedUUID( 900 ) ], true ] },
		{ name: "addChildren again", call: "addChildren", args: [ [ fixedUUID( 900 ) ], true ] },
	] },
	{ type: "OPrimitiveModule", steps: [
		{ name: "setPrimitive", call: "setPrimitive", args: [ "Cube", true ] },
		{ name: "setColor", call: "setColor", args: [ [ 1, 0, 0, 1 ], true ] },
	] },
	{ type: "MeshModule", steps: [
		{ name: "setData", call: "setData", args: [ { positions: [ 0, 0, 0, 1, 0, 0, 0, 1, 0 ], indices: [ 0, 1, 2 ] }, true ] },
	] },
	{ type: "DisplaysModule", extraModules: [ { type: "OCameraModule", UUID: fixedUUID( 902 ) } ], steps: [
		{ name: "setId", call: "setId", args: [ "display", true ] },
		{ name: "setGeometries", call: "setGeometries", args: [ [
			{ label: "display", corners: [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ], [ 1, 1, 0 ] ] },
		], true ] },
		{ name: "setEye", call: "setEye", args: [ [ 0.5, 0.5, 1 ], true ] },
		{ name: "attachCamera", call: "attachCamera", args: [ 0, fixedUUID( 902 ), true ] },
		{ name: "detachCamera", call: "detachCamera", args: [ 0, true ] },
	] },
	{ type: "OCameraModule", steps: [
		{ name: "updateCamera", call: "updateCamera", args: [ { fov: 60, aspect: 2, near: 0.5, far: 100 }, true ] },
		{ name: "updateMatrix", call: "updateMatrix", args: [ { view: MATRIX, projection: MATRIX }, true ] },
	] },
	{ type: "ImageModule", steps: [
		{ name: "setImage", call: "setImage", args: [ "data:image/png;base64,AAAA", true ] },
	] },
	{ type: "Image360Module", steps: [
		{ name: "setImage", call: "setImage", args: [ "data:image/png;base64,BBBB", true ] },
	] },

	/// Legacy modules
	{ type: "FileModule", steps: [
		{ name: "updateFile", call: "updateFile", args: [ { name: "a.txt", type: "text/plain", data: "abc" }, true ] },
	] },
	{ type: "PointsModule", steps: [
		{ name: "addPoints", call: "addPoints", args: [ [ { UUID: fixedUUID( 910 ), position: [ 1, 2, 3 ] }, { UUID: fixedUUID( 911 ), position: [ 4, 5, 6 ] } ], true ] },
		{ name: "updatePoints", call: "updatePoints", args: [ [ { UUID: fixedUUID( 910 ), position: [ 7, 8, 9 ] } ], true ] },
		{ name: "removePoints", call: "removePoints", args: [ [ { UUID: fixedUUID( 911 ) } ], true ] },
	] },
	{ type: "PointsModule", name: "PointsModule clear", steps: [
		{ name: "addPoints", call: "addPoints", args: [ [ { UUID: fixedUUID( 912 ), position: [ 1, 2, 3 ] } ], true ] },
		{ name: "clear", call: "clear", args: [ true ] },
	] },
	{ type: "BezierCurveModule", steps: [
		{ name: "addPoints", call: "addPoints", args: [ [ { UUID: fixedUUID( 920 ), position: [ 0, 0, 0 ] }, { UUID: fixedUUID( 921 ), position: [ 1, 1, 0 ] } ], true ] },
	] },
	{ type: "BezierPatchModule", steps: [
		{ name: "addPoints", call: "addPoints", args: [ [ { UUID: fixedUUID( 930 ), position: [ 0, 0, 0 ] } ], true ] },
	] },
	{ type: "PrimitiveModule", steps: [
		{ name: "updatePrimitive", call: "updatePrimitive", args: [ "Cube", true ] },
		{ name: "updateColor", call: "updateColor", args: [ [ 0, 1, 0, 1 ], true ] },
	] },
	{ type: "SkeletonModule", steps: [
		{ name: "setBones", call: "setBones", args: [ [ { UUID: fixedUUID( 940 ), parent: REGISTRY_UUID }, { UUID: fixedUUID( 941 ), parent: fixedUUID( 940 ) } ], true ] },
		{ name: "setTransforms", call: "setTransforms", args: [ [ { UUID: fixedUUID( 941 ), transform: { translation: [ 1, 0, 0 ] } } ], true ] },
	] },
	{ type: "NoteModule", steps: [
		{ name: "updateText", call: "updateText", args: [ "first line\nsecond line", true ] },
		{ name: "updateTransform", call: "updateTransform", args: [ { translation: [ 0, 1, 0 ] }, true ] },
	] },
	{ type: "PingModule", replies: [ "PONG" ], steps: [
		{ name: "ping", call: "ping", args: [ true ], now: 1000 },
		{ name: "pong", call: "pong", args: [ { pingTime: 1000, pinger: fixedUUID( 970 ) }, true ], now: 1010 },
	] },
	{ type: "AvatarModule", extraModules: [
		{ type: "ObjectModule", UUID: fixedUUID( 960 ) },
		{ type: "ObjectModule", UUID: fixedUUID( 961 ) },
		{ type: "ObjectModule", UUID: fixedUUID( 962 ) },
	], steps: [
		{ name: "setParts", call: "setParts", args: [ { head: fixedUUID( 960 ), left: fixedUUID( 961 ), chest: fixedUUID( 962 ) }, true ] },
		{ name: "setTracked", call: "setTracked", args: [ { left: true }, true ] },
		{ name: "updatePose", call: "updatePose", args: [ { head: { translation: [ 0, 1.6, 0 ], rotation: [ 0, 0, 0, 1 ] }, left: null }, true ] },
	] },
	{ type: "AudioModule", steps: [
		{ name: "setData", call: "setData", args: [ { name: "a.ogg", type: "audio/ogg", data: "data:audio/ogg;base64,AAAA", duration: 10 }, true ] },
		{ name: "setLoop", call: "setLoop", args: [ true, true ] },
		{ name: "setVolume", call: "setVolume", args: [ 0.5, true ] },
		{ name: "setPlayback", call: "setPlayback", args: [ { playing: true, offset: 2, startTime: 1000 }, true ] },
		{ name: "play false", call: "play", args: [ false, true ], now: 4000 },
		{ name: "play", call: "play", args: [ true, true ], now: 5000 },
		{ name: "stop", call: "stop", args: [ true ] },
	] },
	{ type: "GLTFModule", steps: [
		{ name: "setNodesMap", call: "setNodesMap", args: [ [ { nodeId: 0, nodeUUID: fixedUUID( 950 ) } ], true ] },
		{ name: "setLock", call: "setLock", args: [ true, true ] },
	] },
	{ type: "BooleanModule", steps: [
		{ name: "setValue", call: "setValue", args: [ true, true ] },
	] },
	{ type: "ColorModule", steps: [
		{ name: "setColor", call: "setColor", args: [ [ 1, 0, 0.5, 1 ], true ] },
		{ name: "setColor partial", call: "setColor", args: [ [ 0.25, 0.5 ], true ] },
	] },
	{ type: "MenuModule", steps: [
		{ name: "attachModules", call: "attachModules", args: [ [ fixedUUID( 1000 ), fixedUUID( 1001 ) ], true ] },
		{ name: "attachModules duplicates", call: "attachModules", args: [ [ fixedUUID( 1001 ), fixedUUID( 1002 ), fixedUUID( 1002 ) ], true ] },
		{ name: "detachModules", call: "detachModules", args: [ [ fixedUUID( 1000 ), fixedUUID( 1003 ) ], true ] },
	] },
	{ type: "ToggleModule", steps: [
		{ name: "setValue", call: "setValue", args: [ true, true ] },
	] },
	{ type: "ButtonModule", steps: [
		{ name: "trigger", call: "trigger", args: [ true ] },
	] },
	{ type: "TextInputModule", steps: [
		{ name: "updateText", call: "updateText", args: [ "input", true ] },
	] },
	{ type: "LabelModule", steps: [
		{ name: "updateText", call: "updateText", args: [ "label", true ] },
	] },
	{ type: "ColorPickerModule", steps: [
		{ name: "setColor", call: "setColor", args: [ [ 0, 1, 0, 1 ], true ] },
	] },
	{ type: "SliderModule", steps: [
		{ name: "setRange", call: "setRange", args: [ { min: -1, max: 10, step: 0.5 }, true ] },
		{ name: "setRange partial", call: "setRange", args: [ { max: 20 }, true ] },
		{ name: "updateValue", call: "updateValue", args: [ 4.5, true ] },
	] },
	{ type: "SelectorModule", steps: [
		{ name: "addText first", call: "addText", args: [ "first", true ] },
		{ name: "addText second", call: "addText", args: [ "second", true ] },
		{ name: "select", call: "select", args: [ "<uuid:2>", true ] },
		{ name: "select null", call: "select", args: [ null, true ] },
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
 * Replaces "<uuid:n>" tokens in value by the UUIDs they stand for in payloads ( numbered as normalize does ).
 * @param {*} value - JSON value
 * @param {Object[]} payloads - payloads sent so far in the scenario
 * @returns {*} copy of value
 */
export function resolveTokens ( value, payloads ) {
	const tokens = new Map( );
	normalize( payloads, tokens );
	const UUIDs = new Map( [ ...tokens ].map( ( [ UUID, token ] ) => [ token, UUID ] ) );
	const resolve = ( item ) => {
		if ( typeof item == "string" ) {
			return UUIDs.get( item ) ?? item;
		}
		if ( Array.isArray( item ) ) {
			return item.map( resolve );
		}
		if ( item !== null && typeof item == "object" ) {
			return Object.fromEntries( Object.entries( item ).map( ( [ key, entry ] ) => [ key, resolve( entry ) ] ) );
		}
		return item;
	};
	return resolve( value );
}

/**
 * Runs one scenario step on a module: calls step.call with step.args, Date.now( ) pinned to step.now if set.
 * @param {Object} module
 * @param {ScenarioStep} step
 * @param {Object[]} [payloads] - payloads sent so far in the scenario, to resolve "<uuid:n>" tokens
 * @returns {*} method result
 */
export function runStep ( module, step, payloads = [ ] ) {
	const args = resolveTokens( step.args, payloads );
	const call = ( ) => module[ step.call ]( ...args );
	return step.now === undefined ? call( ) : atTime( step.now, call );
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
	const sent = [ ];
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
		sent.push( ...outputs );
		const entry = { step, payloads: normalize( outputs, tokens ) };
		if ( error ) {
			entry.error = error;
		}
		recorded.push( entry );
	};

	let module;
	record( "add", ( ) => { module = registry.addModule( scenario.type, UUID, true ); } );
	for ( const step of scenario.steps ) {
		record( step.name, ( ) => runStep( module, step, sent ) );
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

/**
 * JSON copy of a module state, random UUIDs replaced by the scenario tokens. Uses a copy of tokens, so a UUID
 * only found in the state does not shift the numbering of later payloads.
 * @param {Object} module
 * @param {Map<string, string>} tokens
 * @returns {Object}
 */
function stateOf ( module, tokens ) {
	const [ state ] = normalize( [ module.getState( ) ], new Map( tokens ) );
	return state;
}

/** Date.now( ) value pinned while a receiver applies payloads ( ms ), so its replies are deterministic */
export const RECEIVER_NOW = 2000;

/**
 * Fresh registry with the scenario extra modules, standing for a receiving peer.
 * @param {Scenario} scenario
 * @returns {{ registry: ModulesRegistry, outputs: Object[] }}
 */
function createReceiver ( scenario ) {
	const outputs = [ ];
	const registry = new ModulesRegistry( ( payload ) => outputs.push( payload ) );
	for ( const { type, UUID } of scenario.extraModules ?? [ ] ) {
		registry.addModule( type, UUID );
	}
	return { registry, outputs };
}

/**
 * Feeds payloads to the modules of a registry ( Date.now( ) pinned to RECEIVER_NOW ), then returns the receiver module state and what it sent back.
 * @param {Scenario} scenario
 * @param {Object[]} payloads - raw ( not normalized ) payloads
 * @param {Map<string, string>} tokens
 * @returns {{ state: Object, sends: Object[] }}
 */
function receive ( scenario, payloads, tokens ) {
	const { registry, outputs } = createReceiver( scenario );
	atTime( RECEIVER_NOW, ( ) => {
		for ( const payload of payloads ) {
			registry.getModule( payload.moduleUUID )?.input( structuredClone( payload ) );
		}
	} );
	const module = registry.getModule( scenarioModuleUUID( scenario ) );
	return { state: stateOf( module, tokens ), sends: normalize( outputs, new Map( tokens ) ) };
}

/**
 * @typedef {Object} ProtocolFixture - language neutral fixture, see Protocol/SPEC.md
 * @property {string} name
 * @property {string} type
 * @property {string} moduleUUID
 * @property {Array<{ type: string, UUID: string }>} extraModules
 * @property {string[]} replies
 * @property {number} receiverNow - Date.now( ) pinned on receivers
 * @property {{ payloads: Object[] }} add
 * @property {Array<{ name: string, call: string, args: Array, now?: number, payloads: Object[], state: Object }>} steps
 * @property {{ payloads: Object[] }} state - outputState( ) payload ( late join )
 * @property {{ payloads: Object[] }} remove
 * @property {{ state: Object, sends: Object[] }} receiver - receiver after every step payload
 * @property {{ state: Object, sends: Object[] }} lateJoin - receiver after ADD_MODULE then SET_STATE
 */

/**
 * Runs a scenario like recordScenario, and also records the sender state after each step and what a receiver
 * ends with ( after the commands, and after a late join ).
 * @param {Scenario} scenario
 * @returns {ProtocolFixture}
 */
export function recordProtocol ( scenario ) {
	let outputs = [ ];
	const sent = [ ];
	const registry = new ModulesRegistry( ( payload ) => outputs.push( payload ) );
	const tokens = new Map( );
	const UUID = scenarioModuleUUID( scenario );

	for ( const { type, UUID: extraUUID } of scenario.extraModules ?? [ ] ) {
		registry.addModule( type, extraUUID );
	}

	const run = ( fn ) => {
		outputs = [ ];
		const extra = fn( );
		if ( extra ) {
			outputs.push( extra );
		}
		sent.push( ...outputs );
		return { raw: outputs, payloads: normalize( outputs, tokens ) };
	};

	let module;
	const add = run( ( ) => { module = registry.addModule( scenario.type, UUID, true ); } );
	const steps = scenario.steps.map( ( step ) => {
		const { payloads } = run( ( ) => runStep( module, step, sent ) );
		const entry = { name: step.name, call: step.call, args: JSON.parse( JSON.stringify( step.args ) ) };
		if ( step.now !== undefined ) {
			entry.now = step.now;
		}
		return { ...entry, payloads, state: stateOf( module, tokens ) };
	} );
	const commands = [ ...sent ];
	const state = run( ( ) => module.outputState( ) );
	const remove = run( ( ) => registry.removeModule( UUID, true ) );

	return {
		name: scenarioName( scenario ),
		type: scenario.type,
		moduleUUID: UUID,
		extraModules: scenario.extraModules ?? [ ],
		replies: scenario.replies ?? [ ],
		receiverNow: RECEIVER_NOW,
		add: { payloads: add.payloads },
		steps,
		state: { payloads: state.payloads },
		remove: { payloads: remove.payloads },
		receiver: receive( scenario, commands, tokens ),
		lateJoin: receive( scenario, [ ...add.raw, ...state.raw ], tokens ),
	};
}
