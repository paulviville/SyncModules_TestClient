import ModulesRegistry from "./SyncModules/Core/ModulesRegistry.js";
import ModuleTypes from "./SyncModules/Core/ModuleTypes.js";
import "./SyncModules/index.js";

/**
 * Helpers for single-registry tests ( no network ).
 */

/**
 * Registry whose outputs are captured.
 * @returns {{ registry: ModulesRegistry, outputs: Object[] }}
 */
export function createRegistry ( ) {
	const outputs = [ ];
	const registry = new ModulesRegistry( ( payload ) => outputs.push( payload ) );
	return { registry, outputs };
}

/**
 * Module created through a capturing registry.
 * @param {string} type
 * @param {string} [UUID]
 * @returns {{ module: Object, registry: ModulesRegistry, outputs: Object[] }}
 */
export function createModule ( type, UUID = crypto.randomUUID( ) ) {
	const { registry, outputs } = createRegistry( );
	const module = registry.addModule( type, UUID );
	return { module, registry, outputs };
}

/**
 * Registered module types, without the registry itself.
 * @returns {string[]}
 */
export function moduleTypes ( ) {
	return ModuleTypes.list.filter( type => type != ModulesRegistry.type );
}

/**
 * Payload as received from the network.
 * @param {Object} module
 * @param {string} command
 * @param {Object} data
 */
export function inputCommand ( module, command, data ) {
	module.input( { moduleUUID: module.UUID, timestamp: Date.now( ), command, data } );
}

/**
 * JSON copy, drops undefined values like the network does.
 * @param {*} value
 */
export function json ( value ) {
	return JSON.parse( JSON.stringify( value ) );
}

/**
 * Runs fn and returns every console call of the given levels made during it.
 * @param {string[]} levels
 * @param {Function} fn
 * @returns {Array<{ level: string, args: Array }>}
 */
export function captureConsole ( levels, fn ) {
	const calls = [ ];
	const originals = { };
	for ( const level of levels ) {
		originals[ level ] = console[ level ];
		console[ level ] = ( ...args ) => calls.push( { level, args } );
	}
	try {
		fn( );
	} finally {
		Object.assign( console, originals );
	}
	return calls;
}
