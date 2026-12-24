import '@fontsource-variable/inter';
import './globals.css';
export const metadata = { title: 'PlanTogether', description: 'Less discussion. More decisions. Better plans.' };
export default function Root({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body className="font-sans antialiased">{children}</body></html>;
}
