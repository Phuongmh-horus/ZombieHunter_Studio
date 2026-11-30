// Error boundary for everything a module plugs into the shell (panels, top-bar / status-bar items, HUD widgets, tool option bars):
// a crash in one of them shows a small inline notice and is logged, the rest of the editor keeps working.
import { Component } from 'preact';
import { Empty } from '../ui/kit.jsx';

export class Safe extends Component {
  state = { err: null };
  componentDidCatch(err) { console.error('plug-in crashed:', this.props.id, err); this.setState({ err }); }
  componentDidUpdate(prev) { if (this.state.err && prev.resetKey !== this.props.resetKey) this.setState({ err: null }); }
  render() {
    if (!this.state.err) return this.props.children;
    if (this.props.inline) return <span class="safe-err" data-tip={String(this.state.err.message || this.state.err)}>!</span>;
    return <Empty icon="alert" title={String(this.state.err.message || this.state.err)} hint={this.props.id} />;
  }
}
