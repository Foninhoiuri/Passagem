// Origem: Magic UI (MIT), só o item.
import type { ReactNode } from "react"
import { useEffect, useRef } from "react"
import { motion, useIsPresent, type MotionProps } from "motion/react"
import { desintegrar } from "@/components/Materializar"

// Passagem: `born` deixa a entrada por conta do voo que sai do portal; a saída é o cartão se desfazendo em glifos.
export function AnimatedListItem({ children, born }: { children: ReactNode; born?: boolean }) {
  const animations: MotionProps = {
    initial: born ? false : { scale: 0, opacity: 0 },
    animate: { scale: 1, opacity: 1, originY: 0 },
    exit: { opacity: [1, 1, 0], transition: { duration: 0.85, times: [0, 0.9, 1] } },
    transition: { type: "spring", stiffness: 350, damping: 40 },
  }

  const box = useRef<HTMLDivElement>(null), here = useIsPresent()
  useEffect(() => { if (!here) desintegrar(box.current) }, [here])

  return (
    <motion.div ref={box} {...animations} layout className="mx-auto w-full">
      {children}
    </motion.div>
  )
}

