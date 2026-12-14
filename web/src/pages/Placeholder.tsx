export default function Placeholder({ name }: { name: string }) {
  return <div className="card pad"><h2>{name.replace('-', ' ')}</h2><p>This page is built from the approved design in the next release slice.</p></div>;
}
