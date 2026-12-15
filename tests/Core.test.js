import Assert from "../Assert.js";
import ModuleCore from "../SyncModules/Core/ModuleCore.js";
import ModuleTypes from "../SyncModules/Core/ModuleTypes.js";
import TemplateModule from "../SyncModules/Core/TemplateModule.js";
import ScalarModule from "../SyncModules/values/ScalarModule.js";
import { createRegistry, createModule, moduleTypes, inputCommand, captureConsole } from "../TestUtils.js";

/**
 * Regression tests for SyncModules/Core ( Phase 1 plan, §1 Core ).
 */
export default function ( { describe, it } ) {
	const memory = { modes: [ "memory" ] };

	describe( "Core", ( ) => {
		describe( "ModuleCore", ( ) => {
			it( "input does not throw when a handler fails on malformed data", ( ) => {
				const { module } = createModule( "Vector3Module" );
				const calls = captureConsole( [ "error" ], ( ) => {
					Assert.doesNotThrow( ( ) => inputCommand( module, module.commands.updateVector, { } ) );
				} );
				Assert.ok( calls.length > 0, "the failure should be reported with console.error" );
			}, memory );

			it( "setState without label keeps the current label ( old-format state )", ( ) => {
				const failures = [ ];
				for ( const type of moduleTypes( ) ) {
					const { module } = createModule( type );
					const { label, ...oldState } = module.getState( );
					module.setLabel( "kept" );
					try {
						module.setState( JSON.parse( JSON.stringify( oldState ) ) );
					} catch ( error ) {
						failures.push( `${ type }: ${ error.message }` );
						continue;
					}
					if ( module.label !== "kept" ) {
						failures.push( `${ type }: label ${ module.label }` );
					}
				}
				Assert.deepEqual( failures, [ ], "types losing their label" );
			}, memory );

			it( "constructor label reaches subclasses", ( ) => {
				const module = new ScalarModule( crypto.randomUUID( ), "my scalar" );
				Assert.equal( module.label, "my scalar" );
			}, memory );

			it( "onChange( any ) callbacks receive the change name", ( ) => {
				const { module } = createModule( "ScalarModule" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( data, change ) => changes.push( change ) );
				module.updateValue( 1 );
				Assert.deepEqual( changes, [ module.commands.updateValue ] );
			}, memory );

			it( "commands is the same frozen object on every access", ( ) => {
				const module = new ModuleCore( crypto.randomUUID( ) );
				Assert.ok( Object.isFrozen( module.commands ) );
				Assert.equal( module.commands, module.commands );
			}, memory );
		} );

		describe( "ModulesRegistry", ( ) => {
			it( "addModule returns the existing module for a known UUID", ( ) => {
				const { registry } = createRegistry( );
				const UUID = crypto.randomUUID( );
				const first = registry.addModule( "ScalarModule", UUID );
				Assert.equal( registry.addModule( "ScalarModule", UUID ), first );
			}, memory );

			it( "addModule forwards a label", ( ) => {
				const { registry } = createRegistry( );
				const module = registry.addModule( "ScalarModule", crypto.randomUUID( ), false, "labelled" );
				Assert.equal( module.label, "labelled" );
			}, memory );

			it( "ADD_MODULE with a label creates the module with it", ( ) => {
				const { registry } = createRegistry( );
				const UUID = crypto.randomUUID( );
				inputCommand( registry, registry.commands.addModule, { type: "ScalarModule", UUID, label: "remote label" } );
				Assert.equal( registry.getModule( UUID ).label, "remote label" );
			}, memory );

			it( "setOutputFn after modules were added reaches them", ( ) => {
				const { registry } = createRegistry( );
				const module = registry.addModule( "ScalarModule", crypto.randomUUID( ) );
				const outputs = [ ];
				registry.setOutputFn( ( payload ) => outputs.push( payload ) );
				module.updateValue( 4, true );
				Assert.equal( outputs.length, 1 );
			}, memory );

			it( "a joining peer's own registry state does not remove existing modules", ( ) => {
				/// guard for the dropped "remove modules absent from state" idea: clients send their
				/// ( empty ) registry state when joining
				const { registry } = createRegistry( );
				const UUID = crypto.randomUUID( );
				registry.addModule( "ScalarModule", UUID );
				registry.setState( { modulesData: [ ] } );
				Assert.ok( registry.getModule( UUID ) );
			}, memory );
		} );

		describe( "ModuleTypes", ( ) => {
			it( "registering the same class twice is a no-op", ( ) => {
				Assert.doesNotThrow( ( ) => ModuleTypes.register( ScalarModule ) );
				Assert.equal( ModuleTypes.get( ScalarModule.type ), ScalarModule );
			}, memory );

			it( "registering another class under a used type throws", ( ) => {
				class FakeScalar extends ModuleCore {
					static type = ScalarModule.type;
				}
				Assert.throws( ( ) => ModuleTypes.register( FakeScalar ) );
				Assert.equal( ModuleTypes.get( ScalarModule.type ), ScalarModule );
			}, memory );

			it( "registering does not log", ( ) => {
				class LoggedModule extends ModuleCore {
					static type = `LoggedModule-${ crypto.randomUUID( ) }`;
				}
				const calls = captureConsole( [ "log", "warn" ], ( ) => ModuleTypes.register( LoggedModule ) );
				Assert.equal( calls.length, 0 );
			}, memory );
		} );

		describe( "index.js", ( ) => {
			it( "importing SyncModules/index.js registers every module type", async ( ) => {
				const before = new Set( moduleTypes( ) );
				await import( "../SyncModules/index.js" );
				for ( const type of before ) {
					Assert.ok( ModuleTypes.has( type ), `${ type } not registered` );
				}
				Assert.ok( ModuleTypes.has( "MeshModule" ) && ModuleTypes.has( "OPrimitiveModule" ) );
			}, memory );
		} );

		describe( "uuid", ( ) => {
			const v4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

			it( "falls back when crypto.randomUUID is missing ( plain http )", async ( ) => {
				/// dynamic import: only this test fails on a SyncModules without Core/uuid.js
				const { default: uuid } = await import( "../SyncModules/Core/uuid.js" );
				Object.defineProperty( crypto, "randomUUID", { value: undefined, configurable: true } );
				try {
					const UUIDs = Array.from( { length: 100 }, ( ) => uuid( ) );
					Assert.ok( UUIDs.every( UUID => v4.test( UUID ) ), "not a v4 UUID" );
					Assert.equal( new Set( UUIDs ).size, UUIDs.length, "duplicates" );
					Assert.ok( v4.test( new ScalarModule( ).UUID ), "module default UUID" );
				} finally {
					delete crypto.randomUUID; /// back to Crypto.prototype.randomUUID
				}
				Assert.ok( typeof crypto.randomUUID == "function", "randomUUID not restored" );
			}, memory );
		} );

		describe( "lock", ( ) => {
			it( "setLock sets, notifies and syncs SET_LOCK", ( ) => {
				const { module, outputs } = createModule( "ScalarModule" );
				const changes = [ ];
				module.setOnChange( module.commands.setLock, ( data ) => changes.push( data ) );
				Assert.equal( module.lock, false, "unlocked by default" );

				module.setLock( true, true );
				Assert.equal( module.lock, true );
				Assert.deepEqual( changes, [ { lock: true } ] );
				Assert.deepEqual( outputs.map( ( { command, data } ) => ( { command, data } ) ).at( -1 ), { command: "SET_LOCK", data: { lock: true } } );
			}, memory );

			it( "received SET_LOCK applies and sends nothing back", ( ) => {
				const { module, outputs } = createModule( "TransformModule" );
				outputs.length = 0;
				inputCommand( module, module.commands.setLock, { lock: true } );
				Assert.equal( module.lock, true );
				Assert.deepEqual( outputs, [ ] );
			}, memory );

			it( "state carries the lock, older states keep the current one", ( ) => {
				const { module: source } = createModule( "ObjectModule" );
				source.setLock( true );
				const { module: target } = createModule( "ObjectModule" );
				target.setState( JSON.parse( JSON.stringify( source.getState( ) ) ) );
				Assert.equal( target.lock, true );
				target.setState( { label: "old peer state" } );
				Assert.equal( target.lock, true );
			}, memory );

			it( "GLTFModule keeps sending LOCK and accepts SET_LOCK", ( ) => {
				const { module, outputs } = createModule( "GLTFModule" );
				outputs.length = 0;
				module.setLock( true, true );
				Assert.deepEqual( outputs.map( payload => payload.command ), [ "LOCK" ] );
				inputCommand( module, module.commands.setLock, { lock: false } );
				Assert.equal( module.lock, false );
				Assert.equal( module.getState( ).lock, false );
			}, memory );
		} );

		describe( "tags", ( ) => {
			const sent = ( outputs ) => outputs.map( ( { command, data } ) => ( { command, data } ) );

			it( "addTag / removeTag set, notify { tag } and sync", ( ) => {
				const { module, outputs } = createModule( "ScalarModule" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( data, change ) => changes.push( { change, data } ) );
				outputs.length = 0;

				module.addTag( "a", true );
				Assert.ok( module.hasTag( "a" ) );
				module.removeTag( "a", true );
				Assert.equal( module.hasTag( "a" ), false );
				Assert.deepEqual( changes, [ { change: "ADD_TAG", data: { tag: "a" } }, { change: "REMOVE_TAG", data: { tag: "a" } } ] );
				Assert.deepEqual( sent( outputs ), [ { command: "ADD_TAG", data: { tag: "a" } }, { command: "REMOVE_TAG", data: { tag: "a" } } ] );
			}, memory );

			it( "adding a present tag or removing a missing one does nothing", ( ) => {
				const { module, outputs } = createModule( "ScalarModule" );
				module.addTag( "a" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( data ) => changes.push( data ) );
				outputs.length = 0;

				module.addTag( "a", true );
				module.removeTag( "x", true );
				Assert.deepEqual( changes, [ ] );
				Assert.deepEqual( outputs, [ ] );
				Assert.deepEqual( module.tags, [ "a" ] );
			}, memory );

			it( "tags returns a copy", ( ) => {
				const { module } = createModule( "ScalarModule" );
				module.addTag( "a" );
				module.tags.push( "b" );
				Assert.deepEqual( module.tags, [ "a" ] );
			}, memory );

			it( "a tag that is not a string is ignored with a warning", ( ) => {
				const { module, outputs } = createModule( "ScalarModule" );
				outputs.length = 0;
				const calls = captureConsole( [ "warn", "error" ], ( ) => {
					module.addTag( 5, true );
					module.removeTag( null, true );
					inputCommand( module, module.commands.addTag, undefined );
					inputCommand( module, module.commands.addTag, { tag: 5 } );
				} );
				Assert.deepEqual( module.tags, [ ] );
				Assert.deepEqual( outputs, [ ] );
				Assert.deepEqual( calls.map( call => call.level ), [ "warn", "warn", "warn", "warn" ] );
			}, memory );

			it( "getState has no tags key while empty", ( ) => {
				const { module } = createModule( "ScalarModule" );
				Assert.equal( "tags" in module.getState( ), false );
				module.addTag( "a" );
				Assert.deepEqual( module.getState( ).tags, [ "a" ] );
				module.removeTag( "a" );
				Assert.equal( "tags" in module.getState( ), false );
			}, memory );

			it( "setState replaces the set, leaves it alone without tags, clears on a non array", ( ) => {
				const { module } = createModule( "ObjectModule" );
				module.addTag( "a" );
				module.addTag( "b" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( data, change ) => changes.push( { change, data } ) );

				module.setState( { tags: [ "b", "c" ] } );
				Assert.deepEqual( module.tags, [ "b", "c" ] );
				Assert.deepEqual( changes.filter( ( { change } ) => change.endsWith( "_TAG" ) ), [ { change: "REMOVE_TAG", data: { tag: "a" } }, { change: "ADD_TAG", data: { tag: "c" } } ] );

				module.setState( { label: "old peer state" } );
				Assert.deepEqual( module.tags, [ "b", "c" ] );

				module.setState( { tags: "b" } );
				Assert.deepEqual( module.tags, [ ] );
			}, memory );

			it( "received ADD_TAG / REMOVE_TAG apply and send nothing back", ( ) => {
				const { module, outputs } = createModule( "TransformModule" );
				outputs.length = 0;
				inputCommand( module, module.commands.addTag, { tag: "a" } );
				inputCommand( module, module.commands.addTag, { tag: "b" } );
				inputCommand( module, module.commands.removeTag, { tag: "a" } );
				Assert.deepEqual( module.tags, [ "b" ] );
				Assert.deepEqual( outputs, [ ] );
			}, memory );

			it( "every type accepts tags and keeps them through getState / setState", ( ) => {
				const failures = [ ];
				for ( const type of moduleTypes( ) ) {
					const { module: source } = createModule( type );
					source.addTag( "t" );
					const { module: target } = createModule( type );
					target.setState( JSON.parse( JSON.stringify( source.getState( ) ) ) );
					if ( !target.hasTag( "t" ) ) {
						failures.push( type );
					}
				}
				Assert.deepEqual( failures, [ ], "types losing their tags" );
			}, memory );
		} );

		describe( "TemplateModule", ( ) => {
			it( "templateMethod sets, notifies and syncs the property", ( ) => {
				const module = new TemplateModule( crypto.randomUUID( ) );
				const outputs = [ ];
				const changes = [ ];
				module.setOutputFn( ( payload ) => outputs.push( payload ) );
				module.setOnChange( module.commands.templateCommand, ( data ) => changes.push( data ) );

				module.templateMethod( { templateProperty: "changed" }, true );

				Assert.equal( module.templateProperty, "changed" );
				Assert.equal( changes.length, 1 );
				Assert.equal( outputs.length, 1 );
				Assert.equal( outputs[ 0 ].command, module.commands.templateCommand );
			}, memory );

			it( "getState / setState round-trip", ( ) => {
				const source = new TemplateModule( crypto.randomUUID( ) );
				source.templateMethod( { templateProperty: "state" } );
				source.setLabel( "template" );

				const target = new TemplateModule( crypto.randomUUID( ) );
				target.setState( JSON.parse( JSON.stringify( source.getState( ) ) ) );
				Assert.equal( target.templateProperty, "state" );
				Assert.equal( target.label, "template" );
			}, memory );
		} );
	} );
}
