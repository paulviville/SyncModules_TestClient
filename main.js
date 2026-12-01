import TestRunner from "./TestRunner.js";
import testFiles from "./tests/index.js";
import { recordAll } from "./WireScenarios.js";

/**
 * Test page controller.
 * Query parameters: ?mode=memory|live&url=ws://...&filter=text&failures=1&autorun=1
 */

const elements = {
	controls: document.getElementById( "controls" ),
	mode: document.getElementById( "mode" ),
	url: document.getElementById( "url" ),
	filter: document.getElementById( "filter" ),
	failures: document.getElementById( "failures" ),
	run: document.getElementById( "run" ),
	record: document.getElementById( "record" ),
	summary: document.getElementById( "summary" ),
	results: document.getElementById( "results" ),
	fixtures: document.getElementById( "fixtures" ),
	fixturesOutput: document.getElementById( "fixtures-output" ),
	download: document.getElementById( "download" ),
};

const runner = new TestRunner( );
runner.load( testFiles );

/// state from / to the URL
const params = new URLSearchParams( location.search );
elements.mode.value = params.get( "mode" ) ?? "memory";
elements.url.value = params.get( "url" ) ?? elements.url.value;
elements.filter.value = params.get( "filter" ) ?? "";
elements.failures.checked = params.get( "failures" ) == "1";
document.body.classList.toggle( "failures-only", elements.failures.checked );

function updateURL ( ) {
	const next = new URLSearchParams( );
	next.set( "mode", elements.mode.value );
	if ( elements.url.value != "ws://localhost:3000" ) next.set( "url", elements.url.value );
	if ( elements.filter.value ) next.set( "filter", elements.filter.value );
	if ( elements.failures.checked ) next.set( "failures", "1" );
	history.replaceState( null, "", `?${ next }` );
}

function formatError ( error ) {
	let text = error?.stack ?? String( error );
	if ( error && "expected" in error ) {
		text += `\n\nactual:   ${ JSON.stringify( error.actual ) }\nexpected: ${ JSON.stringify( error.expected ) }`;
	}
	return text;
}

function renderResult ( result ) {
	const item = document.createElement( "li" );
	item.className = result.status;
	item.textContent = `${ result.name } `;

	const duration = document.createElement( "span" );
	duration.className = "duration";
	duration.textContent = result.status == "skip" ? "(skipped in this mode)" : `${ result.duration.toFixed( 1 ) } ms`;
	item.append( duration );

	if ( result.error ) {
		const pre = document.createElement( "pre" );
		pre.textContent = formatError( result.error );
		item.append( pre );
		console.error( `✘ ${ result.name }`, result.error );
	}
	elements.results.append( item );
}

function renderSummary ( results, running = false ) {
	const count = ( status ) => results.filter( result => result.status == status ).length;
	const failed = count( "fail" );
	elements.summary.innerHTML = "";

	const status = document.createElement( "span" );
	status.className = failed ? "fail" : "pass";
	status.textContent = running ? "running… " : failed ? `${ failed } failed` : "all passed";
	elements.summary.append( status, ` — ${ count( "pass" ) } passed, ${ failed } failed, ${ count( "skip" ) } skipped (${ elements.mode.value })` );
}

async function run ( ) {
	updateURL( );
	elements.run.disabled = true;
	elements.results.innerHTML = "";
	elements.fixtures.hidden = true;

	const results = [ ];
	const unsubscribe = runner.onResult( ( result ) => {
		results.push( result );
		renderResult( result );
		renderSummary( results, true );
	} );

	try {
		await runner.run( {
			mode: elements.mode.value,
			url: elements.url.value,
			filter: elements.filter.value,
			timeout: elements.mode.value == "live" ? 15000 : 5000,
		} );
	} finally {
		unsubscribe( );
		elements.run.disabled = false;
	}

	renderSummary( results );
	window.testResults = results; /// for automation
	return results;
}

function record ( ) {
	const json = JSON.stringify( recordAll( ), null, "\t" );
	elements.fixturesOutput.value = json;
	elements.fixtures.hidden = false;
	window.recordedFixtures = json; /// for automation
	return json;
}

elements.controls.addEventListener( "submit", ( event ) => {
	event.preventDefault( );
	run( );
} );
elements.failures.addEventListener( "change", ( ) => {
	document.body.classList.toggle( "failures-only", elements.failures.checked );
	updateURL( );
} );
elements.record.addEventListener( "click", record );
elements.download.addEventListener( "click", ( ) => {
	const blob = new Blob( [ elements.fixturesOutput.value ], { type: "application/json" } );
	const link = document.createElement( "a" );
	link.href = URL.createObjectURL( blob );
	link.download = "wire.json";
	link.click( );
	URL.revokeObjectURL( link.href );
} );

/// automation hooks
window.runTests = run;
window.recordFixtures = record;

renderSummary( [ ] );
elements.summary.textContent = `${ runner.testNames.length } tests loaded`;
if ( params.get( "autorun" ) == "1" ) {
	run( );
}
