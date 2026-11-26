// Octavo Sheets: ChordPro.
// music/   transposition and chord shapes (no React)
// render/  parsing into render lines, and drawing one line
// core/    the section editor's model: lines as text plus tags at letter gaps (no React, no DOM)
// cm/      CodeMirror part of the source view; react/ the editor components
export * from './music/transpose';
export * from './music/chords';
export * from './render/parse';
export { ChordProLineView, ChordName, type ChordProLineViewProps } from './render/ChordProLine';
export { ChordDiagram } from './render/ChordDiagram';
export { abcBlocks, abcCached, hasAbc, loadAbc, renderAbc, type AbcSvg } from './render/abc';
export * from './core/tokens';
export * from './core/ops';
export * from './core/hairpins';
export * from './core/sectionize';
export { locked, deleteBackward, deleteForward } from './cm/lock';
export { SourceView, SectionSource, type SourceViewProps, type SectionSourceProps } from './react/SourceView';
export { ChordView, type ChordViewProps, type DragSource, type SectionRef, type TrashState } from './react/ChordView';
export { SectionEditor, type SectionEditorProps, type Mode } from './react/SectionEditor';
export { Sectionizer, type SectionizerProps } from './react/Sectionizer';
