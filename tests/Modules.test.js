import Assert from "../Assert.js";
import { withNetwork } from "../Network.js";
import { createRegistry, createModule, moduleTypes, inputCommand, json, captureConsole } from "../TestUtils.js";
import { scenarios, scenarioName, scenarioModuleUUID, runStep } from "../WireScenarios.js";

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
						runStep( module, step, outputs );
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
			const corners = [ [ -1, -1, 0 ], [ 1, -1, 0 ], [ -1, 1, 0 ], [ 1, 1, 0 ] ];
			const geometries = [ { label: "wall", corners } ];

			/** Displays module with OCameraModules a and b in the same registry. */
			function withCamera ( ) {
				const { module, registry, outputs } = createModule( "DisplaysModule" );
				const camera = registry.addModule( "OCameraModule", crypto.randomUUID( ) );
				const other = registry.addModule( "OCameraModule", crypto.randomUUID( ) );
				return { module, camera, other, registry, outputs, a: camera.UUID, b: other.UUID };
			}

			it( "id, geometries and eye survive getState / setState", ( ) => {
				const { module: source } = createModule( "DisplaysModule" );
				source.setId( "cave" );
				source.setGeometries( geometries );
				source.setEye( [ 0, 0, 2 ] );
				source.attachCamera( 0, "camera" );
				const { module: target } = createModule( "DisplaysModule" );
				target.setState( json( source.getState( ) ) );
				Assert.equal( target.id, "cave" );
				Assert.deepEqual( target.geometries, source.geometries );
				Assert.deepEqual( target.eye, [ 0, 0, 2 ] );
				Assert.deepEqual( target.cameras, { 0: "camera" } );
			}, memory );

			it( "geometries returns copies", ( ) => {
				const { module } = createModule( "DisplaysModule" );
				module.setGeometries( geometries );
				module.geometries[ 0 ].corners[ 0 ][ 0 ] = 42;
				module.geometries[ 0 ].label = "mutated";
				Assert.equal( module.geometries[ 0 ].corners[ 0 ][ 0 ], -1 );
				Assert.equal( module.geometries[ 0 ].label, "wall" );
			}, memory );

			it( "attachCamera adds a child, re-attaching replaces it, detachCamera removes it", ( ) => {
				const { module, a, b } = withCamera( );
				module.attachCamera( 0, a );
				Assert.deepEqual( module.children, [ a ] );
				module.attachCamera( 0, b );
				Assert.deepEqual( module.children, [ b ] );
				Assert.deepEqual( module.cameras, { 0: b } );
				Assert.doesNotThrow( ( ) => module.detachCamera( 5 ) );
				module.detachCamera( 0 );
				Assert.deepEqual( module.children, [ ] );
				Assert.deepEqual( module.cameras, { } );
			}, memory );

			it( "string and number indices share one key", ( ) => {
				const { module } = createModule( "DisplaysModule" );
				module.attachCamera( "0", "a" );
				module.attachCamera( 0, "b" );
				Assert.deepEqual( module.cameras, { 0: "b" } );
				inputCommand( module, module.commands.detachCamera, { index: "0" } );
				Assert.deepEqual( module.cameras, { } );
				module.attachCamera( "x", "c" );
				Assert.deepEqual( module.cameras, { } );
			}, memory );

			it( "setState detaches cameras missing from the state", ( ) => {
				const { module, a, b } = withCamera( );
				module.attachCamera( 0, a );
				module.attachCamera( 1, b );
				module.setState( { cameras: { 1: b } } );
				Assert.deepEqual( module.cameras, { 1: b } );
				Assert.deepEqual( module.children, [ b ] );
			}, memory );

			it( "offAxisMatrices: centered eye gives a symmetric frustum", ( ) => {
				const DisplaysModule = createModule( "DisplaysModule" ).module.constructor;
				const { view, projection } = DisplaysModule.offAxisMatrices( corners, [ 0, 0, 1 ], 1, 10 );
				Assert.equal( projection[ 0 ], 1 );
				Assert.equal( projection[ 5 ], 1 );
				Assert.equal( projection[ 8 ], 0 );
				Assert.equal( projection[ 9 ], 0 );
				Assert.equal( projection[ 11 ], -1 );
				Assert.deepEqual( view.slice( 12 ), [ -0, -0, -1, 1 ] );
			}, memory );

			it( "offAxisMatrices: eye on or behind the plane, degenerate corners give undefined", ( ) => {
				const DisplaysModule = createModule( "DisplaysModule" ).module.constructor;
				Assert.equal( DisplaysModule.offAxisMatrices( corners, [ 0, 0, 0 ], 1, 10 ), undefined );
				Assert.equal( DisplaysModule.offAxisMatrices( corners, [ 0, 0, -1 ], 1, 10 ), undefined );
				const flat = [ [ 0, 0, 0 ], [ 0, 0, 0 ], [ 0, 1, 0 ], [ 0, 1, 0 ] ];
				Assert.equal( DisplaysModule.offAxisMatrices( flat, [ 0, 0, 1 ], 1, 10 ), undefined );
			}, memory );

			it( "computeMatrices sets the attached camera matrices", ( ) => {
				const { module, camera, outputs } = withCamera( );
				module.setGeometries( geometries );
				module.attachCamera( 0, camera.UUID );
				Assert.deepEqual( camera.matrices, { } );
				module.computeMatrices( );
				Assert.equal( camera.matrices.projection.length, 16 );
				Assert.equal( camera.matrices.view.length, 16 );
				Assert.equal( outputs.length, 0 );
			}, memory );

			it( "autoCompute sends UPDATE_MATRIX", ( ) => {
				const { module, camera, outputs } = withCamera( );
				module.autoCompute = true;
				module.setGeometries( geometries );
				module.attachCamera( 0, camera.UUID );
				Assert.ok( outputs.some( payload => payload.moduleUUID == camera.UUID && payload.command == "UPDATE_MATRIX" ) );
			}, memory );
		} );

		describe( "OCameraModule", ( ) => {
			const MATRIX = [ 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 1, 2, 3, 1 ];

			it( "matrices are undefined until set", ( ) => {
				const { module } = createModule( "OCameraModule" );
				Assert.deepEqual( module.matrices, { } );
			}, memory );

			it( "updateCamera changes only the given fields", ( ) => {
				const { module } = createModule( "OCameraModule" );
				const before = module.camera;
				module.updateCamera( { fov: 70 } );
				Assert.deepEqual( module.camera, { ...before, fov: 70 } );
			}, memory );

			it( "updateMatrix keeps the matrix not given, and copies", ( ) => {
				const { module } = createModule( "OCameraModule" );
				const view = [ ...MATRIX ];
				module.updateMatrix( { view } );
				module.updateMatrix( { projection: MATRIX } );
				view[ 0 ] = 42;
				Assert.deepEqual( module.matrices, { view: MATRIX, projection: MATRIX } );
			}, memory );

			it( "camera and matrices survive getState / setState", ( ) => {
				const { module: source } = createModule( "OCameraModule" );
				source.updateCamera( { fov: 30, aspect: 2, near: 0.5, far: 100 } );
				source.updateMatrix( { view: MATRIX, projection: MATRIX } );
				const { module: target } = createModule( "OCameraModule" );
				target.setState( json( source.getState( ) ) );
				Assert.deepEqual( target.camera, source.camera );
				Assert.deepEqual( target.matrices, source.matrices );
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

		describe( "AvatarModule", ( ) => {
			/**
			 * Avatar with one ObjectModule part per role.
			 * @param {Object} registry
			 * @param {boolean} [sync]
			 */
			const createAvatar = ( registry, sync = false ) => {
				const avatar = registry.addModule( "AvatarModule", crypto.randomUUID( ), sync );
				const parts = { };
				for ( const role of Object.values( avatar.roles ) ) {
					parts[ role ] = registry.addModule( "ObjectModule", crypto.randomUUID( ), sync );
				}
				avatar.setParts( Object.fromEntries(
					Object.entries( parts ).map( ( [ role, part ] ) => [ role, part.UUID ] )
				), sync );
				return { avatar, parts };
			};

			const pose = ( translation, rotation = [ 0, 0, 0, 1 ] ) => ( { translation, rotation } );

			it( "setParts adds the parts as children", ( ) => {
				const { registry } = createRegistry( );
				const { avatar, parts } = createAvatar( registry );
				Assert.deepEqual( avatar.children, Object.values( parts ).map( part => part.UUID ) );
				Assert.equal( avatar.getPart( "left" ), parts.left );
				Assert.equal( parts.head.parent, avatar.UUID );
			}, memory );

			it( "setParts ignores unknown roles", ( ) => {
				const { registry } = createRegistry( );
				const avatar = registry.addModule( "AvatarModule", crypto.randomUUID( ) );
				captureConsole( [ "warn" ], ( ) => avatar.setParts( { tail: crypto.randomUUID( ) } ) );
				Assert.deepEqual( Object.keys( avatar.parts ), [ "head", "left", "right", "chest" ] );
			}, memory );

			it( "updatePose moves the parts, keeps their scale and sends one command", ( ) => {
				const { registry, outputs } = createRegistry( );
				const { avatar, parts } = createAvatar( registry );
				parts.left.updateTransform( { scale: [ 0.1, 0.1, 0.1 ] } );
				outputs.length = 0;

				avatar.updatePose( { head: pose( [ 0, 1.6, 0 ] ), left: pose( [ -0.3, 1, -0.2 ] ) }, true );

				Assert.deepEqual( parts.head.transform.translation, [ 0, 1.6, 0 ] );
				Assert.deepEqual( parts.left.transform.translation, [ -0.3, 1, -0.2 ] );
				Assert.deepEqual( parts.left.transform.scale, [ 0.1, 0.1, 0.1 ] );
				Assert.deepEqual( parts.right.transform.translation, [ 0, 0, 0 ], "missing role unchanged" );
				Assert.deepEqual( outputs.map( payload => payload.command ), [ avatar.commands.updatePose ] );
			}, memory );

			it( "updatePose sets the tracked roles, null is not tracked", ( ) => {
				const { registry } = createRegistry( );
				const { avatar } = createAvatar( registry );
				avatar.updatePose( { head: pose( [ 0, 1.6, 0 ] ), left: pose( [ 0, 1, 0 ] ), right: null } );
				Assert.deepEqual( avatar.tracked, { head: true, left: true, right: false } );
				avatar.updatePose( { left: null } );
				Assert.deepEqual( avatar.tracked, { head: true, left: false, right: false } );
			}, memory );

			it( "the chest follows the head, around the vertical axis only", ( ) => {
				const { registry } = createRegistry( );
				const { avatar, parts } = createAvatar( registry );
				const half = Math.SQRT1_2;

				const pitch = Math.PI / 8; /// looking 45° up
				avatar.updatePose( { head: pose( [ 1, 1.6, 2 ], [ Math.sin( pitch ), 0, 0, Math.cos( pitch ) ] ) } );
				Assert.deepEqual( parts.chest.transform.translation, [ 1, 1.6, 2 ] );
				const [ x, y, z, w ] = parts.chest.transform.rotation;
				Assert.ok( Math.abs( x ) + Math.abs( y ) + Math.abs( z ) < 1e-6 && Math.abs( w ) > 0.999999, "no pitch" );

				avatar.updatePose( { head: pose( [ 0, 1.6, 0 ], [ 0, half, 0, half ] ) } ); /// turned left
				const chestRotation = parts.chest.transform.rotation;
				Assert.ok( [ 0, half, 0, half ].every( ( value, i ) => Math.abs( value - chestRotation[ i ] ) < 1e-6 ), "yaw kept" );
			}, memory );

			it( "a part that leaves the avatar loses its role", ( ) => {
				const { registry } = createRegistry( );
				const { avatar, parts } = createAvatar( registry );
				avatar.removeChildren( [ parts.left.UUID ] );
				Assert.equal( avatar.parts.left, null );

				const other = registry.addModule( "ObjectModule", crypto.randomUUID( ) );
				other.addChildren( [ parts.right.UUID ] ); /// moved to another parent
				Assert.equal( avatar.parts.right, null );

				registry.removeModule( parts.head.UUID );
				Assert.equal( avatar.parts.head, null );
			}, memory );

			it( "parts and tracked survive getState / setState", ( ) => {
				const { registry } = createRegistry( );
				const { avatar } = createAvatar( registry );
				avatar.updatePose( { head: pose( [ 0, 1.6, 0 ] ), right: pose( [ 0, 1, 0 ] ) } );
				const { module: target } = createModule( "AvatarModule" ); /// other registry: no part moves
				target.setState( json( avatar.getState( ) ) );
				Assert.deepEqual( target.parts, avatar.parts );
				Assert.deepEqual( target.tracked, avatar.tracked );
			}, memory );

			it( "peers, server and late joiners get the part poses from one command", async ( context ) => {
				await withNetwork( context, 2, async ( network ) => {
					const [ peer0, peer1 ] = network.peers;
					const { avatar, parts } = createAvatar( peer0.registry, true );
					await network.flush( );
					network.resetLogs( );

					avatar.updatePose( { head: pose( [ 0, 1.6, 0 ] ), left: pose( [ -0.3, 1, 0 ] ), right: null }, true );
					await network.flush( );

					Assert.deepEqual( peer0.sent.map( payload => payload.command ), [ avatar.commands.updatePose ] );
					Assert.deepEqual( peer1.sent, [ ], "peer echoed" );
					const fromServer = network.messages.filter( message => message.from == "server" && message.to == peer0.name );
					Assert.deepEqual( fromServer, [ ], "server echoed" );

					const late = await network.addPeer( );
					await network.flush( );
					for ( const registry of [ peer1.registry, network.server, late.registry ] ) {
						Assert.deepEqual( registry.getModule( parts.left.UUID ).transform.translation, [ -0.3, 1, 0 ] );
						Assert.deepEqual( registry.getModule( parts.chest.UUID ).transform.translation, [ 0, 1.6, 0 ] );
						Assert.deepEqual( registry.getModule( avatar.UUID ).tracked, { head: true, left: true, right: false } );
						Assert.equal( registry.getModule( avatar.UUID ).getPart( "left" )?.UUID, parts.left.UUID );
					}
				} );
			}, memory );
		} );

		describe( "AudioModule", ( ) => {
			const data = { name: "a.mp3", type: "audio/mpeg", data: "data:audio/mpeg;base64,AAAA", duration: 10 };

			/// module playing since `seconds` ago, from offset
			const playingSince = ( module, seconds, offset = 0 ) =>
				module.setPlayback( { playing: true, offset, startTime: Date.now( ) - seconds * 1000 } );

			it( "commands notify the same data they send", ( ) => {
				const { module, outputs } = createModule( "AudioModule" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( changeData, change ) => changes.push( { change, data: json( changeData ) } ) );

				module.setData( data, true );
				module.setLoop( true, true );
				module.setVolume( 0.5, true );
				module.play( true, true );
				module.play( false, true );
				module.stop( true );

				Assert.deepEqual( outputs.map( payload => payload.command ), [ "SET_DATA", "SET_LOOP", "SET_VOLUME", "PLAY", "PLAY", "PLAY" ] );
				outputs.forEach( ( payload, i ) => {
					Assert.deepEqual( changes[ i ], { change: payload.command, data: json( payload.data ) } );
				} );
			}, memory );

			it( "play, pause and stop set the playback", ( ) => {
				const { module } = createModule( "AudioModule" );
				module.setData( data );

				module.play( );
				Assert.equal( module.playing, true );
				Assert.equal( module.playback.offset, 0 );
				Assert.ok( module.playback.startTime <= Date.now( ) );

				playingSince( module, 3 );
				module.play( false );
				Assert.deepEqual( module.playback.playing, false );
				Assert.equal( module.playback.startTime, null );
				Assert.ok( Math.abs( module.playback.offset - 3 ) < 0.1, `paused at ${ module.playback.offset }` );

				module.play( );
				Assert.ok( Math.abs( module.playback.offset - 3 ) < 0.1, "resumed from the pause position" );

				module.stop( );
				Assert.deepEqual( module.playback, { playing: false, offset: 0, startTime: null } );
			}, memory );

			it( "currentTime loops, stops at the end otherwise", ( ) => {
				const { module } = createModule( "AudioModule" );
				module.setData( data );

				playingSince( module, 13 );
				Assert.equal( module.ended, true );
				Assert.equal( module.currentTime, 10 );

				module.setLoop( true );
				Assert.equal( module.ended, false );
				Assert.ok( Math.abs( module.currentTime - 3 ) < 0.1, `looped to ${ module.currentTime }` );
			}, memory );

			it( "play( true ) on an ended track restarts it", ( ) => {
				const { module } = createModule( "AudioModule" );
				module.setData( data );
				playingSince( module, 13 );

				module.play( );
				Assert.equal( module.playback.offset, 0 );
				Assert.equal( module.ended, false );
			}, memory );

			it( "local setLoop while playing restarts from the current position first", ( ) => {
				const { module, outputs } = createModule( "AudioModule" );
				module.setData( data );
				module.setLoop( true );
				playingSince( module, 13 );

				module.setLoop( false, true );
				Assert.deepEqual( outputs.map( payload => payload.command ), [ "PLAY", "SET_LOOP" ] );
				Assert.ok( Math.abs( outputs[ 0 ].data.offset - 3 ) < 0.1, `rebased at ${ outputs[ 0 ].data.offset }` );
				Assert.equal( module.ended, false );
			}, memory );

			it( "local setData stops the playback first", ( ) => {
				const { module, outputs } = createModule( "AudioModule" );
				module.setData( data );
				playingSince( module, 2 );

				module.setData( { ...data, name: "b.mp3" }, true );
				Assert.deepEqual( outputs.map( payload => payload.command ), [ "PLAY", "SET_DATA" ] );
				Assert.equal( module.playing, false );
			}, memory );

			it( "received commands are applied as sent", ( ) => {
				const { module, outputs } = createModule( "AudioModule" );
				const playback = { playing: true, offset: 4, startTime: 1000 };
				inputCommand( module, module.commands.setLoop, { loop: true } );
				inputCommand( module, module.commands.play, playback );
				inputCommand( module, module.commands.setData, { data } );
				Assert.deepEqual( module.playback, playback );
				Assert.deepEqual( module.data, data );
				Assert.deepEqual( outputs, [ ], "echoed" );
			}, memory );

			it( "late joiners get the playback and compute the same position", async ( context ) => {
				await withNetwork( context, 1, async ( network ) => {
					const [ peer0 ] = network.peers;
					const module = peer0.registry.addModule( "AudioModule", crypto.randomUUID( ), true );
					await network.flush( );
					module.setData( data, true );
					module.setLoop( true, true );
					module.setVolume( 0.25, true );
					module.setPlayback( { playing: true, offset: 1, startTime: Date.now( ) - 12000 }, true );
					await network.flush( );

					const late = await network.addPeer( );
					await network.flush( );
					const copy = late.registry.getModule( module.UUID );
					Assert.ok( copy, "module not received" );
					Assert.deepEqual( copy.playback, module.playback );
					Assert.deepEqual( [ copy.loop, copy.volume, copy.data ], [ true, 0.25, data ] );
					Assert.ok( Math.abs( copy.currentTime - 3 ) < 0.1, `late joiner at ${ copy.currentTime }` );
				} );
			}, memory );
		} );

		describe( "PositionalAudioModule", ( ) => {
			it( "commands notify the same data they send, state round trip", ( ) => {
				const { module, outputs } = createModule( "PositionalAudioModule" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( changeData, change ) => changes.push( { change, data: json( changeData ) } ) );

				module.setRefDistance( 2, true );
				module.setMaxDistance( 50, true );
				module.setRolloffFactor( 3, true );
				module.setDistanceModel( "linear", true );
				module.setDirectionalCone( { innerAngle: 90, outerAngle: 180, outerGain: 0.2 }, true );

				Assert.deepEqual( outputs.map( payload => payload.command ),
					[ "SET_REF_DISTANCE", "SET_MAX_DISTANCE", "SET_ROLLOFF_FACTOR", "SET_DISTANCE_MODEL", "SET_DIRECTIONAL_CONE" ] );
				outputs.forEach( ( payload, i ) => {
					Assert.deepEqual( changes[ i ], { change: payload.command, data: json( payload.data ) } );
				} );

				const { module: copy } = createModule( "PositionalAudioModule" );
				copy.setState( json( module.getState( ) ) );
				Assert.deepEqual(
					[ copy.refDistance, copy.maxDistance, copy.rolloffFactor, copy.distanceModel, copy.cone ],
					[ 2, 50, 3, "linear", { innerAngle: 90, outerAngle: 180, outerGain: 0.2 } ] );
			}, memory );

			it( "partial cone keeps the other fields", ( ) => {
				const { module } = createModule( "PositionalAudioModule" );
				module.setDirectionalCone( { outerGain: 0.5 } );
				Assert.deepEqual( module.cone, { innerAngle: 360, outerAngle: 360, outerGain: 0.5 } );
			}, memory );

			it( "unknown distance model is ignored", ( ) => {
				const { module, outputs } = createModule( "PositionalAudioModule" );
				const calls = captureConsole( [ "warn" ], ( ) => module.setDistanceModel( "cubic", true ) );
				Assert.equal( module.distanceModel, "inverse" );
				Assert.deepEqual( outputs, [ ] );
				Assert.equal( calls.length, 1 );
			}, memory );

			it( "showHelper is local: notified, never sent, not in the state", ( ) => {
				const { module, outputs } = createModule( "PositionalAudioModule" );
				const notified = [ ];
				module.setOnChange( module.constructor.changes.showHelper, ( { visible } ) => notified.push( visible ) );
				module.showHelper( false );
				Assert.deepEqual( notified, [ false ] );
				Assert.equal( module.helperVisible, false );
				Assert.deepEqual( outputs, [ ] );
				Assert.equal( module.getState( ).helperVisible, undefined );
			}, memory );
		} );

		describe( "Menu modules", ( ) => {
			const sent = ( outputs ) => outputs.map( ( { command, data } ) => ( { command, data: json( data ) } ) );

			it( "BooleanModule and ToggleModule: setValue coerces, round trip", ( ) => {
				for ( const type of [ "BooleanModule", "ToggleModule" ] ) {
					const { module, outputs } = createModule( type );
					Assert.equal( module.value, false );
					module.setValue( 1, true );
					Assert.equal( module.value, true );
					Assert.deepEqual( sent( outputs ), [ { command: "SET_VALUE", data: { value: true } } ] );
					const { module: copy } = createModule( type );
					copy.setState( json( module.getState( ) ) );
					Assert.equal( copy.value, true );
				}
			}, memory );

			it( "ColorModule and ColorPickerModule: missing components are 0, getter is a copy", ( ) => {
				for ( const type of [ "ColorModule", "ColorPickerModule" ] ) {
					const { module, outputs } = createModule( type );
					Assert.deepEqual( module.color, [ 1, 1, 1, 1 ] );
					module.setColor( [ 0.5 ], true );
					Assert.deepEqual( module.color, [ 0.5, 0, 0, 0 ] );
					module.color[ 0 ] = 9;
					Assert.equal( module.color[ 0 ], 0.5 );
					Assert.deepEqual( sent( outputs ), [ { command: "SET_COLOR", data: { color: [ 0.5, 0, 0, 0 ] } } ] );
					const { module: copy } = createModule( type );
					copy.setState( json( module.getState( ) ) );
					Assert.deepEqual( copy.color, [ 0.5, 0, 0, 0 ] );
				}
			}, memory );

			it( "MenuModule: attach ignores duplicates and itself, detach ignores unknown", ( ) => {
				const { module, outputs } = createModule( "MenuModule" );
				const [ a, b, c ] = [ crypto.randomUUID( ), crypto.randomUUID( ), crypto.randomUUID( ) ];
				module.attachModules( [ a, b, a, module.UUID ], true );
				module.attachModules( [ b ], true );
				module.detachModules( [ c ], true );
				module.detachModules( [ a ], true );
				Assert.deepEqual( module.modules, [ b ] );
				Assert.deepEqual( sent( outputs ), [
					{ command: "ATTACH_MODULES", data: { UUIDs: [ a, b ] } },
					{ command: "DETACH_MODULES", data: { UUIDs: [ a ] } },
				] );
			}, memory );

			it( "MenuModule: setState replaces the list, received commands are not echoed", ( ) => {
				const { module, outputs } = createModule( "MenuModule" );
				const [ a, b, c ] = [ crypto.randomUUID( ), crypto.randomUUID( ), crypto.randomUUID( ) ];
				module.attachModules( [ a, b ] );
				module.setState( { modules: [ c, a ] } );
				Assert.deepEqual( module.modules, [ c, a ] );
				inputCommand( module, module.commands.attachModules, { UUIDs: [ b ] } );
				inputCommand( module, module.commands.detachModules, { UUIDs: [ c ] } );
				Assert.deepEqual( module.modules, [ a, b ] );
				Assert.deepEqual( outputs, [ ], "echoed" );
			}, memory );

			it( "SliderModule: partial range keeps fields, value is not clamped", ( ) => {
				const { module, outputs } = createModule( "SliderModule" );
				Assert.deepEqual( [ module.min, module.max, module.step ], [ 0, 1, 0 ] );
				module.setRange( { max: 10 }, true );
				module.updateValue( 20, true );
				Assert.deepEqual( [ module.min, module.max, module.step ], [ 0, 10, 0 ] );
				Assert.equal( module.value, 20 );
				Assert.deepEqual( sent( outputs )[ 0 ], { command: "SET_RANGE", data: { min: 0, max: 10, step: 0 } } );
				const { module: copy } = createModule( "SliderModule" );
				copy.setState( json( module.getState( ) ) );
				Assert.deepEqual( [ copy.min, copy.max, copy.step, copy.value ], [ 0, 10, 0, 20 ] );
			}, memory );

			it( "SelectorModule: select is not checked against options, round trip", ( ) => {
				const { module, outputs } = createModule( "SelectorModule" );
				Assert.equal( module.selected, null );
				const option = crypto.randomUUID( );
				module.select( option, true );
				Assert.equal( module.selected, option );
				module.select( undefined );
				Assert.equal( module.selected, null );
				Assert.deepEqual( sent( outputs ), [ { command: "SELECT", data: { UUID: option } } ] );
				module.addText( "a" );
				module.select( option );
				const { module: copy } = createModule( "SelectorModule" );
				copy.setState( json( module.getState( ) ) );
				Assert.equal( copy.selected, option );
				Assert.equal( copy.getState( ).textLogs.length, 1 );
			}, memory );

			it( "typed primitives keep their type", ( ) => {
				for ( const type of [ "ButtonModule", "TextInputModule", "LabelModule", "ToggleModule", "ColorPickerModule" ] ) {
					const { module } = createModule( type );
					Assert.equal( module.constructor.type, type );
				}
			}, memory );
		} );

		describe( "NoteModule", ( ) => {
			it( "updateText notifies the same data it sends, state round trip", ( ) => {
				const { module, outputs } = createModule( "NoteModule" );
				const changes = [ ];
				module.setOnChange( module.commands.any, ( data, change ) => changes.push( { change, data: json( data ) } ) );
				Assert.equal( module.text, "" );

				module.updateText( "first\nsecond", true );
				Assert.deepEqual( outputs.map( ( { command, data } ) => ( { command, data } ) ),
					[ { command: "UPDATE_TEXT", data: { text: "first\nsecond" } } ] );
				Assert.deepEqual( changes, [ { change: "UPDATE_TEXT", data: { text: "first\nsecond" } } ] );

				const { module: copy } = createModule( "NoteModule" );
				copy.setState( json( module.getState( ) ) );
				Assert.equal( copy.text, "first\nsecond" );
			}, memory );

			it( "received text is applied, not echoed", ( ) => {
				const { module, outputs } = createModule( "NoteModule" );
				inputCommand( module, module.commands.updateText, { text: "received" } );
				Assert.equal( module.text, "received" );
				Assert.deepEqual( outputs, [ ], "echoed" );
			}, memory );

			it( "late joiners get the text, the transform and the parent", async ( context ) => {
				await withNetwork( context, 1, async ( network ) => {
					const [ peer0 ] = network.peers;
					const parent = peer0.registry.addModule( "ObjectModule", crypto.randomUUID( ), true );
					const note = peer0.registry.addModule( "NoteModule", crypto.randomUUID( ), true );
					await network.flush( );
					parent.addChildren( [ note.UUID ], true );
					note.updateText( "note", true );
					note.updateTransform( { translation: [ 1, 2, 3 ] }, true );
					await network.flush( );

					const late = await network.addPeer( );
					await network.flush( );
					const copy = late.registry.getModule( note.UUID );
					Assert.ok( copy, "module not received" );
					Assert.equal( copy.text, "note" );
					Assert.equal( copy.parent, parent.UUID );
					Assert.deepEqual( copy.transform.translation, [ 1, 2, 3 ] );
				} );
			} );
		} );

		describe( "PointsModule", ( ) => {
			const A = { UUID: "a", position: [ 1, 2, 3 ] };
			const B = { UUID: "b", position: [ 4, 5, 6 ] };

			it( "add, update and remove send only the given points", ( ) => {
				const { module, outputs } = createModule( "PointsModule" );
				module.addPoints( [ A, B ], true );
				module.updatePoints( [ { UUID: "a", position: [ 0, 0, 1 ] } ], true );
				module.removePoints( [ { UUID: "b" } ], true );

				Assert.deepEqual( outputs.slice( -3 ).map( payload => [ payload.command, json( payload.data ) ] ), [
					[ module.commands.addPoints, { points: [ A, B ] } ],
					[ module.commands.updatePoints, { points: [ { UUID: "a", position: [ 0, 0, 1 ] } ] } ],
					[ module.commands.removePoints, { points: [ { UUID: "b" } ] } ],
				] );
				Assert.deepEqual( module.points, [ { UUID: "a", position: [ 0, 0, 1 ] } ] );
			}, memory );

			it( "onChange gets every point, not only the changed ones", ( ) => {
				const { module } = createModule( "PointsModule" );
				module.addPoints( [ A ] );
				const changes = [ ];
				module.setOnChange( module.commands.addPoints, ( data ) => changes.push( json( data ) ) );
				module.addPoints( [ B ] );
				Assert.deepEqual( changes, [ { points: [ A, B ] } ] );
			}, memory );

			it( "missing coordinates become 0, positions are copies", ( ) => {
				const { module } = createModule( "PointsModule" );
				const position = [ 1 ];
				module.addPoints( [ { UUID: "a", position } ] );
				position[ 0 ] = 9;
				Assert.deepEqual( module.getPoint( "a" ), [ 1, 0, 0 ] );
				module.points[ 0 ].position[ 0 ] = 9;
				Assert.deepEqual( module.getPoint( "a" ), [ 1, 0, 0 ] );
			}, memory );

			it( "update and remove of unknown points do nothing", ( ) => {
				const { module } = createModule( "PointsModule" );
				module.addPoints( [ A ] );
				module.updatePoints( [ { UUID: "x", position: [ 0, 0, 0 ] } ] );
				module.removePoints( [ { UUID: "x" } ] );
				Assert.deepEqual( module.points, [ A ] );
			}, memory );

			it( "clear empties the points and syncs CLEAR", ( ) => {
				const { module, outputs } = createModule( "PointsModule" );
				module.addPoints( [ A, B ] );
				module.clear( true );
				Assert.deepEqual( module.points, [ ] );
				Assert.equal( outputs.at( -1 ).command, module.commands.clear );
			}, memory );

			/// skipped: known defect, architecture doc §7.1 ( kept by the user )
			it( "setState replaces the points instead of adding to them ( defect §7.1, skipped )", ( ) => {
				const { module } = createModule( "PointsModule" );
				module.addPoints( [ A ] );
				module.setState( { points: [ B ] } );
				Assert.deepEqual( module.points, [ B ] );
			}, { modes: [ ] } );
		} );

		describe( "TriggerModule", ( ) => {
			it( "trigger notifies and syncs every time, with no state", ( ) => {
				const { module, outputs } = createModule( "TriggerModule" );
				let count = 0;
				module.setOnChange( module.commands.trigger, ( ) => count++ );
				module.trigger( true );
				module.trigger( true );
				Assert.equal( count, 2 );
				Assert.deepEqual( outputs.filter( payload => payload.moduleUUID == module.UUID ).map( payload => payload.command ),
					[ module.commands.trigger, module.commands.trigger ] );
				Assert.deepEqual( Object.keys( json( module.getState( ) ) ).sort( ), [ "label", "lock" ] );
			}, memory );

			it( "a received TRIGGER notifies and is not sent back", ( ) => {
				const { module, outputs } = createModule( "TriggerModule" );
				let count = 0;
				module.setOnChange( module.commands.trigger, ( ) => count++ );
				const sent = outputs.length;
				inputCommand( module, module.commands.trigger, { } );
				Assert.equal( count, 1 );
				Assert.equal( outputs.length, sent );
			}, memory );
		} );

		describe( "Lights", ( ) => {
			const lights = {
				AmbientLightModule: { },
				DirectionalLightModule: { target: [ 1, 2, 3 ] },
				PointLightModule: { distance: 5, decay: 2 },
				SpotLightModule: { distance: 5, decay: 2, penumbra: 0.3, angle: 0.5 },
			};

			it( "every light is an ObjectModule with color and intensity", ( ) => {
				for ( const type of Object.keys( lights ) ) {
					const { module } = createModule( type );
					Assert.ok( "transform" in json( module.getState( ) ), `${ type }: no transform` );
					module.setColor( [ 1, 0, 0 ] );
					module.setIntensity( 0.5 );
					Assert.deepEqual( [ module.color, module.intensity ], [ [ 1, 0, 0 ], 0.5 ], type );
				}
			}, memory );

			it( "SpotLightModule inherits the PointLightModule commands", ( ) => {
				const { module } = createModule( "SpotLightModule" );
				inputCommand( module, module.commands.setDistance, { distance: 7 } );
				Assert.equal( module.distance, 7 );
			}, memory );

			it( "the full state survives getState / setState", ( ) => {
				for ( const [ type, fields ] of Object.entries( lights ) ) {
					const { module } = createModule( type );
					module.setColor( [ 0, 1, 0 ] );
					module.setIntensity( 2 );
					module.updateTransform( { translation: [ 1, 1, 1 ] } );
					module.setState( { ...json( module.getState( ) ), ...fields } );

					const { module: copy } = createModule( type );
					copy.setState( json( module.getState( ) ) );
					Assert.deepEqual( json( copy.getState( ) ), json( module.getState( ) ), type );
					for ( const [ key, value ] of Object.entries( fields ) ) {
						Assert.deepEqual( copy[ key ], value, `${ type }.${ key }` );
					}
					Assert.deepEqual( [ copy.color, copy.intensity ], [ [ 0, 1, 0 ], 2 ], type );
				}
			}, memory );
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
