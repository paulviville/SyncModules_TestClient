import Assert from "../Assert.js";
import { createModule, inputCommand } from "../TestUtils.js";

/**
 * Listener unsubscribe ( Phase 1 plan, §2 ).
 */
export default function ( { describe, it } ) {
	const memory = { modes: [ "memory" ] };

	describe( "Listeners", ( ) => {
		it( "setOnChange returns an unsubscribe function", ( ) => {
			const { module } = createModule( "ScalarModule" );
			const calls = [ ];
			const unsubscribe = module.setOnChange( module.commands.updateValue, ( { value } ) => calls.push( value ) );
			Assert.equal( typeof unsubscribe, "function" );

			module.updateValue( 1 );
			unsubscribe( );
			module.updateValue( 2 );
			Assert.deepEqual( calls, [ 1 ] );
		}, memory );

		it( "setOnCommand returns an unsubscribe function", ( ) => {
			const { module } = createModule( "ScalarModule" );
			const calls = [ ];
			const unsubscribe = module.setOnCommand( module.commands.updateValue, ( { value } ) => calls.push( value ) );
			Assert.equal( typeof unsubscribe, "function" );

			inputCommand( module, module.commands.updateValue, { value: 1 } );
			unsubscribe( );
			inputCommand( module, module.commands.updateValue, { value: 2 } );
			Assert.deepEqual( calls, [ 1 ] );
			Assert.equal( module.value, 2, "built-in handler must stay" );
		}, memory );

		it( "unsubscribing twice is harmless", ( ) => {
			const { module } = createModule( "ScalarModule" );
			const unsubscribe = module.setOnChange( module.commands.updateValue, ( ) => { } );
			unsubscribe( );
			Assert.doesNotThrow( unsubscribe );
		}, memory );

		it( "removeOnChange removes only that callback", ( ) => {
			const { module } = createModule( "ScalarModule" );
			const calls = [ ];
			const first = ( ) => calls.push( "first" );
			const second = ( ) => calls.push( "second" );
			module.setOnChange( module.commands.updateValue, first );
			module.setOnChange( module.commands.updateValue, second );

			module.removeOnChange( module.commands.updateValue, first );
			module.updateValue( 1 );
			Assert.deepEqual( calls, [ "second" ] );
		}, memory );

		it( "removeOnCommand removes only that callback", ( ) => {
			const { module } = createModule( "ScalarModule" );
			const calls = [ ];
			const extra = ( ) => calls.push( "extra" );
			module.setOnCommand( module.commands.updateValue, extra );

			module.removeOnCommand( module.commands.updateValue, extra );
			inputCommand( module, module.commands.updateValue, { value: 3 } );
			Assert.deepEqual( calls, [ ] );
			Assert.equal( module.value, 3 );
		}, memory );

		it( "the same function subscribed twice is removed one subscription at a time", ( ) => {
			const { module } = createModule( "ScalarModule" );
			let count = 0;
			const callback = ( ) => ++count;
			const unsubscribeFirst = module.setOnChange( module.commands.updateValue, callback );
			module.setOnChange( module.commands.updateValue, callback );

			unsubscribeFirst( );
			module.updateValue( 1 );
			Assert.equal( count, 1 );
		}, memory );

		it( "removing a module clears its change listeners", ( ) => {
			const { module, registry } = createModule( "ScalarModule" );
			const calls = [ ];
			module.setOnChange( module.commands.updateValue, ( value ) => calls.push( value ) );
			module.setOnChange( module.commands.any, ( value ) => calls.push( value ) );

			registry.removeModule( module.UUID );
			module.updateValue( 5 ); /// a view still holding the module
			Assert.deepEqual( calls, [ ] );
		}, memory );

		it( "removing an ObjectModule subclass clears its change listeners", ( ) => {
			const { module, registry } = createModule( "PointLightModule" );
			const calls = [ ];
			module.setOnChange( module.commands.setIntensity, ( value ) => calls.push( value ) );

			registry.removeModule( module.UUID );
			module.setIntensity( 5 );
			Assert.deepEqual( calls, [ ] );
		}, memory );

		it( "registry removeModule listeners still fire before the module is cleared", ( ) => {
			const { module, registry } = createModule( "ScalarModule" );
			const removed = [ ];
			registry.setOnChange( registry.commands.removeModule, ( { UUID } ) => removed.push( UUID ) );
			registry.removeModule( module.UUID );
			Assert.deepEqual( removed, [ module.UUID ] );
		}, memory );
	} );
}
