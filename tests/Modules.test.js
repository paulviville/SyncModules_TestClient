import Assert from "../Assert.js";
import { withNetwork } from "../Network.js";
import { createRegistry, createModule, moduleTypes, inputCommand, json, captureConsole } from "../TestUtils.js";
import { scenarios, scenarioName, scenarioModuleUUID } from "../WireScenarios.js";

/**
 * Regression tests for module bugs ( Phase 1 plan, §1 ).
 */
export default function ( { describe, it } ) {
	const memory = { modes: [ "memory" ] };

	describe( "Modules", ( ) => {
		describe( "every type", ( ) => {
			it( "label survives getState / setState", ( ) => {
				const failures = [ ];
				for ( const type of moduleTypes( ) ) {
					const { module: source } = createModule( type );
					source.setLabel( `label of ${ type }` );
					const { module: target } = createModule( type );
					target.setState( json( source.getState( ) ) );
					if ( target.label != source.label ) {
						failures.push( type );
					}
				}
				Assert.deepEqual( failures, [ ], "types losing their label" );
			}, memory );

			it( "setState( { } ) ( old or partial state ) does not throw", ( ) => {
				const failures = [ ];
				for ( const type of moduleTypes( ) ) {
					const { module } = createModule( type );
					try {
						module.setState( { } );
					} catch ( error ) {
						failures.push( `${ type }: ${ error.message }` );
					}
				}
				Assert.deepEqual( failures, [ ], "types throwing" );
			}, memory );

			it( "onChange data equals the command data", ( ) => {
				/// Points types send the changed points but notify every point
				const skipped = [ "PointsModule", "BezierCurveModule", "BezierPatchModule" ];
				const failures = [ ];
				for ( const scenario of scenarios ) {
					if ( skipped.includes( scenario.type ) ) {
						continue;
					}

					const { registry, outputs } = createRegistry( );
					for ( const { type, UUID } of scenario.extraModules ?? [ ] ) {
						registry.addModule( type, UUID );
					}
					const module = registry.addModule( scenario.type, scenarioModuleUUID( scenario ) );
					const changes = [ ];
					module.setOnChange( module.commands.any, ( data, change ) => changes.push( { change, data: json( data ) } ) );

					for ( const step of scenario.steps ) {
						step.run( module, registry );
					}

					for ( const payload of outputs.filter( payload => payload.moduleUUID == module.UUID ) ) {
						const data = json( payload.data );
						const found = changes.some( ( { change, data: changeData } ) =>
							change == payload.command && JSON.stringify( changeData ) == JSON.stringify( data ) );
						if ( !found ) {
							failures.push( `${ scenarioName( scenario ) }: ${ payload.command }` );
						}
					}
				}
				Assert.deepEqual( failures, [ ], "changes notified with other data than the command" );
			}, memory );

			it( "constructors do not log", ( ) => {
				const calls = captureConsole( [ "log" ], ( ) => {
					for ( const type of moduleTypes( ) ) {
						createModule( type );
					}
				} );
				Assert.deepEqual( calls.map( call => String( call.args[ 0 ] ) ), [ ] );
			}, memory );
		} );

		describe( "SwitchModule", ( ) => {
			it( "remote TOGGLE applies the value", ( ) => {
				const { module } = createModule( "SwitchModule" );
				inputCommand( module, module.commands.toggle, { value: true } );
				Assert.equal( module.value, true );
			}, memory );
		} );

		describe( "TextLogModule", ( ) => {
			it( "updateText changes the text and keeps the author id", ( ) => {
				const { module } = createModule( "TextLogModule" );
				module.addText( "before" );
				const [ log ] = module.textLogs;
				Assert.doesNotThrow( ( ) => module.updateText( { UUID: log.UUID, text: "after" } ) );
				Assert.deepEqual( module.getTextLog( log.UUID ), { ...log, text: "after" } );
			}, memory );

			it( "removeText removes the entry from the ordered list", ( ) => {
				const { module } = createModule( "TextLogModule" );
				module.addText( "a" );
				module.addText( "b" );
				const [ a, b ] = module.textLogs;
				module.removeText( { UUID: a.UUID } );
				Assert.deepEqual( module.textLogs, [ b ] );
			}, memory );

			it( "removeText syncs REMOVE_TEXT and notifies removeText", ( ) => {
				const { module, outputs } = createModule( "TextLogModule" );
				module.addText( "a" );
				const [ a ] = module.textLogs;
				const changes = [ ];
				module.setOnChange( module.commands.removeText, ( data ) => changes.push( data ) );
				module.removeText( { UUID: a.UUID }, true );
				Assert.equal( outputs.at( -1 ).command, "REMOVE_TEXT" );
				Assert.equal( changes.length, 1 );
			}, memory );

			it( "setState replaces the logs instead of appending", ( ) => {
				const { module } = createModule( "TextLogModule" );
				module.addText( "a" );
				const state = json( module.getState( ) );
				module.setState( state );
				module.setState( state );
				Assert.equal( module.textLogs.length, 1 );
			}, memory );
		} );

		describe( "DisplaysModule", ( ) => {
			const display = { label: "d", UUID: crypto.randomUUID( ), corners: [ [ 0, 0, 0 ], [ 1, 0, 0 ], [ 0, 1, 0 ], [ 1, 1, 0 ] ] };

			it( "setState accepts a display without matrices", ( ) => {
				const { module: source } = createModule( "DisplaysModule" );
				source.addDisplay( display );
				const { module: target } = createModule( "DisplaysModule" );
				Assert.doesNotThrow( ( ) => target.setState( json( source.getState( ) ) ) );
				Assert.equal( target.displays.length, 1 );
			}, memory );

			it( "displays returns copies", ( ) => {
				const { module } = createModule( "DisplaysModule" );
				module.addDisplay( display );
				module.displays[ 0 ].corners[ 0 ][ 0 ] = 42;
				module.displays[ 0 ].label = "mutated";
				Assert.equal( module.displays[ 0 ].corners[ 0 ][ 0 ], 0 );
				Assert.equal( module.displays[ 0 ].label, "d" );
			}, memory );
		} );

		describe( "TransformModule", ( ) => {
			it( "accepts a zero scale", ( ) => {
				const { module } = createModule( "TransformModule" );
				module.updateTransform( { scale: [ 0, 1, 1 ] } );
				Assert.deepEqual( module.transform.scale, [ 0, 1, 1 ] );
			}, memory );
		} );

		describe( "OPrimitiveModule", ( ) => {
			it( "primitive types are static", ( ) => {
				const { module } = createModule( "OPrimitiveModule" );
				Assert.ok( module.constructor.primitiveTypes?.Cube, "OPrimitiveModule.primitiveTypes" );
			}, memory );

			it( "rejects an unknown primitive", ( ) => {
				const { module } = createModule( "OPrimitiveModule" );
				module.setPrimitive( "Cube" );
				module.setPrimitive( "Banana" );
				Assert.equal( module.primitive, "Cube" );
			}, memory );
		} );

		describe( "MeshModule", ( ) => {
			it( "keeps the GLTFImportController API used by MeshGUI", ( ) => {
				/// MeshGUI drives a MeshModule with GLTFImportController: updateFile -> setData
				const { module } = createModule( "MeshModule" );
				Assert.doesNotThrow( ( ) => module.setNodesMap( [ ], true ) );
				module.updateFile( { name: "mesh.glb" } );
				Assert.deepEqual( module.data, { name: "mesh.glb" } );
			}, memory );
		} );

		describe( "ObjectModule", ( ) => {
			it( "works without a registry", ( ) => {
				const { module } = createModule( "ObjectModule" );
				module.setRegistry( undefined );
				Assert.doesNotThrow( ( ) => module.addChildren( [ crypto.randomUUID( ) ] ) );
				Assert.doesNotThrow( ( ) => module.delete( ) );
			}, memory );

			it( "re-parenting removes the child from its previous parent", ( ) => {
				const { registry } = createRegistry( );
				const [ a, b, c ] = [ 0, 1, 2 ].map( ( ) => registry.addModule( "ObjectModule", crypto.randomUUID( ) ) );
				a.addChildren( [ c.UUID ] );
				b.addChildren( [ c.UUID ] );
				Assert.deepEqual( a.children, [ ] );
				Assert.deepEqual( b.children, [ c.UUID ] );
				Assert.equal( c.parent, b.UUID );
			}, memory );

			it( "notifies setParent ( local only ) when the parent changes", ( ) => {
				const { registry, outputs } = createRegistry( );
				const [ a, b, c ] = [ 0, 1, 2 ].map( ( ) => registry.addModule( "ObjectModule", crypto.randomUUID( ) ) );
				const parents = [ ];
				const setParent = c.constructor.changes.setParent;
				c.setOnChange( setParent, ( { parent } ) => parents.push( parent ) );
				outputs.length = 0;

				a.addChildren( [ c.UUID ] );
				a.addChildren( [ c.UUID ] ); /// same parent: no notification
				b.addChildren( [ c.UUID ] );
				b.removeChildren( [ c.UUID ] );

				Assert.deepEqual( parents, [ a.UUID, b.UUID, "00000000-0000-0000-0000-000000000000" ] );
				Assert.deepEqual( outputs.map( payload => payload.command ).filter( command => command == setParent ), [ ], "never sent" );
			}, memory );

			it( "ImageModule and Image360Module are scene graph nodes", ( ) => {
				const { registry } = createRegistry( );
				const parent = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				const image = registry.addModule( "ImageModule", crypto.randomUUID( ) );
				const image360 = registry.addModule( "Image360Module", crypto.randomUUID( ) );
				parent.addChildren( [ image.UUID, image360.UUID ] );
				Assert.deepEqual( parent.children, [ image.UUID, image360.UUID ] );
				Assert.equal( image360.parent, parent.UUID );
				Assert.deepEqual( image.getState( ).children, [ ] );
			}, memory );

			it( "rejects cycles", ( ) => {
				const { registry } = createRegistry( );
				const [ a, b, c ] = [ 0, 1, 2 ].map( ( ) => registry.addModule( "ObjectModule", crypto.randomUUID( ) ) );
				a.addChildren( [ b.UUID ] );
				b.addChildren( [ c.UUID ] );
				c.addChildren( [ a.UUID ] );
				Assert.deepEqual( c.children, [ ] );
				Assert.equal( a.parent, "00000000-0000-0000-0000-000000000000" );
			}, memory );

			it( "deleting a child whose parent is already gone does not throw", ( ) => {
				const { registry } = createRegistry( );
				const parent = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				const child = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				parent.addChildren( [ child.UUID ] );
				registry.modules.delete( parent.UUID ); /// parent vanished without cleanup
				Assert.doesNotThrow( ( ) => registry.removeModule( child.UUID ) );
			}, memory );

			it( "removing a module received from the network sends nothing", ( ) => {
				const { registry, outputs } = createRegistry( );
				const parent = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				const child = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				parent.addChildren( [ child.UUID ] );
				inputCommand( registry, registry.commands.removeModule, { UUID: parent.UUID } );
				Assert.deepEqual( outputs.map( payload => payload.command ), [ ] );
			}, memory );

			it( "removing a parent sends each command once across peers and server", async ( context ) => {
				await withNetwork( context, 2, async ( network ) => {
					const [ peer0 ] = network.peers;
					const parent = peer0.registry.addModule( "ObjectModule", crypto.randomUUID( ), true );
					const child = peer0.registry.addModule( "ObjectModule", crypto.randomUUID( ), true );
					await network.flush( );
					parent.addChildren( [ child.UUID ], true );
					await network.flush( );
					network.resetLogs( );

					peer0.registry.removeModule( parent.UUID, true );
					await network.flush( );

					const sentByOthers = network.peers.slice( 1 ).flatMap( peer => peer.sent );
					Assert.deepEqual( sentByOthers.map( payload => payload.command ), [ ], "other peers echoed" );
					const fromServer = network.messages.filter( message => message.from == "server" );
					Assert.deepEqual( fromServer.map( message => message.payload.command ), [ ], "server echoed" );
				} );
			}, memory );
		} );

		describe( "PingModule", ( ) => {
			it( "a received ping is answered with the ping data plus pongTime and ponger", ( ) => {
				const { module, outputs } = createModule( "PingModule" );
				outputs.length = 0;
				const pingData = { pingTime: 1000, pinger: "someone else" };
				inputCommand( module, module.commands.ping, pingData );

				Assert.equal( outputs.length, 1, "one answer" );
				const [ { command, data } ] = outputs;
				Assert.equal( command, "PONG" );
				Assert.contains( data, { ...pingData, ponger: module.localUUID } );
				Assert.ok( typeof data.pongTime == "number" && data.pongTime >= 1000, "pongTime" );
			}, memory );

			it( "only the pinger stores the round trip, by ponger", ( ) => {
				const { module, outputs } = createModule( "PingModule" );
				module.ping( true );
				const { data: pingData } = outputs.at( -1 );
				Assert.deepEqual( Object.keys( pingData ).sort( ), [ "pingTime", "pinger" ] );
				Assert.equal( pingData.pinger, module.localUUID );

				const received = [ ];
				module.setOnChange( module.constructor.changes.pongReceived, ( data ) => received.push( data ) );
				inputCommand( module, module.commands.pong, { ...pingData, pongTime: Date.now( ), ponger: "ponger A" } );
				inputCommand( module, module.commands.pong, { pingTime: pingData.pingTime, pinger: "another pinger", pongTime: Date.now( ), ponger: "ponger B" } );

				Assert.deepEqual( [ ...module.pongs.keys( ) ], [ "ponger A" ] );
				Assert.ok( module.pongs.get( "ponger A" ) >= 0, "round trip" );
				Assert.deepEqual( received.map( data => data.ponger ), [ "ponger A" ] );
				module.clearPongs( );
				Assert.equal( module.pongs.size, 0 );
			}, memory );

			it( "a ping reaches every peer and their pongs come back to the pinger", async ( context ) => {
				await withNetwork( context, 3, async ( network ) => {
					const [ peer0, peer1, peer2 ] = network.peers;
					const UUID = crypto.randomUUID( );
					const ping0 = peer0.registry.addModule( "PingModule", UUID, true );
					await network.flush( );

					ping0.ping( true );
					await network.flush( );

					const pongers = [ ...ping0.pongs.keys( ) ];
					for ( const peer of [ peer1, peer2 ] ) {
						Assert.ok( pongers.includes( peer.registry.getModule( UUID ).localUUID ), `${ peer.name } answered` );
						Assert.equal( peer.registry.getModule( UUID ).pongs.size, 0, `${ peer.name } stored nothing` );
					}
					Assert.ok( !pongers.includes( ping0.localUUID ), "no pong from itself" );
					if ( context.mode == "memory" ) {
						/// the server copy answers too
						Assert.ok( pongers.includes( network.server.getModule( UUID ).localUUID ), "server answered" );
					}
				} );
			} );
		} );

		describe( "GLTFModule ( legacy )", ( ) => {
			it( "remote LOCK applies the lock", ( ) => {
				const { module } = createModule( "GLTFModule" );
				inputCommand( module, module.commands.lock, { lock: true } );
				Assert.equal( module.lock, true );
			}, memory );
		} );
	} );
}
