/**
 * ComfyUI Active Node Highlighter
 * 
 * Highlights the currently executing node by inverting its colors.
 * Compatible with both legacy LiteGraph frontend and new Vue frontend.
 * 
 * @author kadevin
 * @license MIT
 */

import { app } from "/scripts/app.js";
import { api } from "/scripts/api.js";

const EXTENSION_NAME = "ActiveNodeHighlighter";

/**
 * Inverts a hex color string
 * @param {string} color - Hex color like "#RRGGBB" or "#RGB"
 * @returns {string} Inverted hex color
 */
function invertColor(color) {
    if (!color || typeof color !== 'string') {
        return null;
    }

    // Handle hex colors
    if (color.startsWith('#')) {
        let hex = color.slice(1);

        // Expand shorthand (#RGB -> #RRGGBB)
        if (hex.length === 3) {
            hex = hex.split('').map(c => c + c).join('');
        }

        if (hex.length === 6) {
            const r = 255 - parseInt(hex.slice(0, 2), 16);
            const g = 255 - parseInt(hex.slice(2, 4), 16);
            const b = 255 - parseInt(hex.slice(4, 6), 16);
            return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${b.toString(16).padStart(2, '0')}`;
        }
    }

    // Handle rgb/rgba colors
    const rgbMatch = color.match(/rgba?\s*\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*[\d.]+)?\s*\)/i);
    if (rgbMatch) {
        const r = 255 - parseInt(rgbMatch[1]);
        const g = 255 - parseInt(rgbMatch[2]);
        const b = 255 - parseInt(rgbMatch[3]);
        return `rgb(${r}, ${g}, ${b})`;
    }

    return null;
}

/**
 * Extension state management
 */
const state = {
    // Currently highlighted node ID (only one at a time)
    currentNodeId: null,
    // Original colors of the currently highlighted node
    originalColor: null,
    originalBgColor: null,
    // Flag to indicate if execution is in progress
    isExecuting: false
};

/**
 * Restores the currently highlighted node to its original colors
 */
function restoreCurrentNode() {
    if (state.currentNodeId === null) {
        return;
    }

    const graph = app.graph;
    if (!graph) {
        state.currentNodeId = null;
        return;
    }

    const node = graph.getNodeById(state.currentNodeId);
    if (node) {
        // Restore original colors (could be undefined, which is fine)
        node.color = state.originalColor;
        node.bgcolor = state.originalBgColor;

        // Trigger redraw
        if (node.setDirtyCanvas) {
            node.setDirtyCanvas(true, true);
        }
    }

    // Clear state
    state.currentNodeId = null;
    state.originalColor = null;
    state.originalBgColor = null;
}

/**
 * Highlights a node by inverting its colors
 * @param {number} nodeId - The node ID to highlight
 */
function highlightNode(nodeId) {
    const graph = app.graph;
    if (!graph) return;

    const node = graph.getNodeById(nodeId);
    if (!node) return;

    // Save original colors BEFORE modifying
    state.currentNodeId = nodeId;
    state.originalColor = node.color;
    state.originalBgColor = node.bgcolor;

    // Apply inverted colors
    // Use default ComfyUI node colors if undefined
    const baseColor = node.color || "#353535";
    const baseBgColor = node.bgcolor || "#232323";

    const invertedColor = invertColor(baseColor);
    const invertedBgColor = invertColor(baseBgColor);

    if (invertedColor) node.color = invertedColor;
    if (invertedBgColor) node.bgcolor = invertedBgColor;

    // Trigger redraw
    if (node.setDirtyCanvas) {
        node.setDirtyCanvas(true, true);
    }
}

/**
 * Handles node execution event
 * @param {string|number|null} nodeId - The ID of the currently executing node
 */
function handleExecuting(nodeId) {
    // First, always restore the previous node
    restoreCurrentNode();

    // If nodeId is null, execution has finished
    if (nodeId === null || nodeId === undefined) {
        state.isExecuting = false;
        // Trigger canvas redraw
        requestAnimationFrame(() => {
            if (app.canvas) {
                app.canvas.setDirty(true, true);
            }
        });
        return;
    }

    // Convert to number if string
    const numericNodeId = typeof nodeId === 'string' ? parseInt(nodeId, 10) : nodeId;

    // Highlight the new node
    highlightNode(numericNodeId);

    // Trigger canvas redraw using requestAnimationFrame for performance
    requestAnimationFrame(() => {
        if (app.canvas) {
            app.canvas.setDirty(true, true);
        }
    });
}

/**
 * Reset all state when execution starts or errors
 */
function resetState() {
    restoreCurrentNode();
    state.isExecuting = false;

    // Trigger canvas redraw
    requestAnimationFrame(() => {
        if (app.canvas) {
            app.canvas.setDirty(true, true);
        }
    });
}

// Register the extension
app.registerExtension({
    name: EXTENSION_NAME,

    async setup() {
        // Listen for executing events
        api.addEventListener("executing", ({ detail }) => {
            // The detail can be {node: nodeId} or just nodeId depending on version
            let nodeId = null;
            if (detail && typeof detail === 'object') {
                nodeId = detail.node;
            } else {
                nodeId = detail;
            }
            handleExecuting(nodeId);
        });

        // Listen for execution start to ensure clean state
        api.addEventListener("execution_start", () => {
            resetState();
            state.isExecuting = true;
        });

        // Listen for execution error to restore colors
        api.addEventListener("execution_error", () => {
            resetState();
        });

        // Listen for execution interrupted
        api.addEventListener("execution_interrupted", () => {
            resetState();
        });

        console.log(`[${EXTENSION_NAME}] Extension loaded successfully`);
    }
});
