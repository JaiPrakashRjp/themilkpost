type Packet = { brand: string; name: string; size: string; image_url?: string | null };

/** The packet's picture from the backend, or a drawn packet until the admin uploads one. */
export function PacketArt({ product, className = "" }: { product: Packet; className?: string }) {
  const label = `${product.brand} ${product.name} ${product.size}`;
  if (product.image_url) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={product.image_url} alt={label} className={`object-contain ${className}`} />;
  }
  return (
    <svg viewBox="0 0 120 150" className={className} role="img" aria-label={label}>
      {/* body with crimped top and bottom */}
      <path d="M22 18 L98 18 L102 30 L102 126 L98 138 L22 138 L18 126 L18 30 Z"
        fill="#fff" stroke="#0a0a0a" strokeWidth="3" strokeLinejoin="round" />
      <path d="M22 18 L98 18 L102 30 L18 30 Z" fill="#0a0a0a" />
      <path d="M18 126 L102 126 L98 138 L22 138 Z" fill="#0a0a0a" />
      {/* label band */}
      <rect x="18" y="52" width="84" height="46" fill="#f4f4f4" stroke="#0a0a0a" strokeWidth="2" />
      <text x="60" y="70" textAnchor="middle" fontSize="10" fontWeight="800" letterSpacing="1.5" fill="#0a0a0a">
        {product.brand.toUpperCase()}
      </text>
      <text x="60" y="90" textAnchor="middle" fontSize="16" fontWeight="800" fill="#0a0a0a">
        {product.size}
      </text>
    </svg>
  );
}
