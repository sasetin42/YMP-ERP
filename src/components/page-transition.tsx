'use client';

import { motion } from 'framer-motion';
import { usePathname } from 'next/navigation';

export function PageTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();

  // Keyed on the pathname, but intentionally without AnimatePresence: waiting
  // for an exit animation delayed every sidebar click before the next page
  // could render. The new route now mounts on the same frame as navigation and
  // only performs a short, compositor-friendly fade/slide.
  return (
    <motion.div
      key={pathname}
      initial={{ opacity: 0.85, y: 3 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
      data-page-transition=""
      className="w-full h-full"
    >
      {children}
    </motion.div>
  );
}
