import React from 'react';

interface State {
  error: Error | null;
}

/**
 * Las vistas se cargan bajo demanda (React.lazy). Si se publica una versión nueva mientras la app
 * está abierta, los chunks antiguos dejan de existir y la importación falla: en vez de una pantalla
 * en blanco, se ofrece recargar.
 */
export class ChunkErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('[ui] error de renderizado', error);
  }

  render() {
    if (!this.state.error) return this.props.children;
    const isChunk = /dynamically imported module|Importing a module script failed|ChunkLoadError|Loading chunk/i.test(
      `${this.state.error.name} ${this.state.error.message}`,
    );
    return (
      <div className="max-w-md mx-auto my-24 text-center px-6" role="alert">
        <p className="text-white font-bold mb-2">
          {isChunk ? 'Hay una versión nueva de LiveSync Pro' : 'Algo salió mal al mostrar esta vista'}
        </p>
        <p className="text-sm text-slate-400 mb-6">
          {isChunk ? 'Recarga para usarla. Tus proyectos están guardados en la nube.' : 'Recarga la página; si se repite, escríbenos.'}
        </p>
        <button
          onClick={() => window.location.reload()}
          className="px-6 py-3 rounded-xl bg-cyan-500 text-black text-xs font-bold uppercase tracking-widest hover:bg-cyan-400"
        >
          Recargar
        </button>
      </div>
    );
  }
}
