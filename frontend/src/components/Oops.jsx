import { Component } from "react";

/** If a page breaks, say so and offer a way out, instead of leaving a blank screen. */
export default class Oops extends Component {
  constructor(props) { super(props); this.state = { broken: false }; }

  static getDerivedStateFromError() { return { broken: true }; }

  render() {
    if (!this.state.broken) return this.props.children;
    return (
      <main className="mx-auto max-w-2xl px-4 py-20 sm:px-6">
        <h1 className="text-3xl">This page broke</h1>
        <p className="mt-3 text-gray">That's on us. Your items and messages are fine.</p>
        <a className="btn mt-6" href="/">Go to the home page</a>
      </main>
    );
  }
}
