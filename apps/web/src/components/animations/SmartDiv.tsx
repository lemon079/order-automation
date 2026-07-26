'use client';

import { motion, HTMLMotionProps } from 'framer-motion';
import { forwardRef } from 'react';

export interface SmartDivProps extends HTMLMotionProps<"div"> {
    layout?: boolean;
}

export const SmartDiv = forwardRef<HTMLDivElement, SmartDivProps>(
    ({ layout = true, children, ...props }, ref) => {
        return (
            <motion.div ref={ref} layout={layout} {...props}>
                {children}
            </motion.div>
        );
    }
);

SmartDiv.displayName = 'SmartDiv';
