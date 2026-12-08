export const metadata = { title: 'Receivables Management' };

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'Arial, Helvetica, sans-serif', background: '#f5f7fa', color: '#1f2933' }}>
        {children}
      </body>
    </html>
  );
}
