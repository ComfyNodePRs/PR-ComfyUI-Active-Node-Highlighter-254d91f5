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
 * Execution state tracking
 */
let isExecuting = false;

/**
 * Inverts a hex color string
 * @param {string} color - Hex color like "#RRGGBB" or "#RGB"
 * @returns {string} Inverted hex color
 */
function invertColor(color) {
    if (!color || typeof color !== 'string') {
        return color;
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

    // Fallback: return a high-contrast default
    return "#FFFF00";
}

/**
 * Store for original node colors
 * Map<nodeId, {color: string, bgcolor: string}>
 */
const originalColors = new Map();

/**
 * Currently highlighted node ID
 */
let currentHighlightedNodeId = null;

/**
 * Highlights a node by inverting its colors
 * @param {Object} node - LiteGraph node object
 */
function highlightNode(node) {
    if (!node) return;

    const nodeId = node.id;

    // Save original colors if not already saved
    if (!originalColors.has(nodeId)) {
        originalColors.set(nodeId, {
            color: node.color,
            bgcolor: node.bgcolor
        });
    }

    // Apply inverted colors
    const origColors = originalColors.get(nodeId);
    node.color = invertColor(origColors.color || "#333333");
    node.bgcolor = invertColor(origColors.bgcolor || "#353535");

    // Mark as dirty to trigger redraw - synchronous
    if (node.setDirtyCanvas) {
        node.setDirtyCanvas(true, true);
    }
    if (app.canvas) {
        app.canvas.setDirty(true, true);
    }
}

/**
 * Restores a node to its original colors
 * @param {Object} node - LiteGraph node object
 */
function restoreNode(node) {
    if (!node) return;

    const nodeId = node.id;
    const origColors = originalColors.get(nodeId);

    if (origColors) {
        node.color = origColors.color;
        node.bgcolor = origColors.bgcolor;
        originalColors.delete(nodeId);

        // Mark as dirty to trigger redraw - synchronous
        if (node.setDirtyCanvas) {
            node.setDirtyCanvas(true, true);
        }
        if (app.canvas) {
            app.canvas.setDirty(true, true);
        }
    }
}

/**
 * Restores a specific node by ID
 * @param {string|number} nodeId - The node ID to restore
 */
function restoreNodeById(nodeId) {
    const graph = app.graph;
    if (!graph) return;

    const numericId = typeof nodeId === 'string' ? parseInt(nodeId, 10) : nodeId;
    const node = graph.getNodeById(numericId);
    if (node) {
        restoreNode(node);
    }

    // Clear current highlight if it matches
    if (currentHighlightedNodeId === numericId) {
        currentHighlightedNodeId = null;
    }
}

/**
 * Restores all nodes to their original colors
 */
function restoreAllNodes() {
    const graph = app.graph;
    if (!graph) return;

    // Create a copy of the keys to iterate safely
    const nodeIds = Array.from(originalColors.keys());
    for (const nodeId of nodeIds) {
        const node = graph.getNodeById(nodeId);
        if (node) {
            const origColors = originalColors.get(nodeId);
            if (origColors) {
                node.color = origColors.color;
                node.bgcolor = origColors.bgcolor;
                if (node.setDirtyCanvas) {
                    node.setDirtyCanvas(true, true);
                }
            }
        }
    }
    originalColors.clear();
    currentHighlightedNodeId = null;

    // Trigger canvas redraw
    if (app.canvas) {
        app.canvas.setDirty(true, true);
    }
}

/**
 * Handles node execution event
 * @param {string|number|null} nodeId - The ID of the currently executing node
 */
function handleExecuting(nodeId) {
    const graph = app.graph;
    if (!graph) return;

    // If nodeId is null, execution has finished for this prompt
    if (nodeId === null || nodeId === undefined) {
        isExecuting = false;
        restoreAllNodes();
        return;
    }

    isExecuting = true;

    // Convert to number if string
    const numericNodeId = typeof nodeId === 'string' ? parseInt(nodeId, 10) : nodeId;

    // Skip if already highlighting this node
    if (currentHighlightedNodeId === numericNodeId) {
        return;
    }

    // Restore ALL previously highlighted nodes first (not just the current one)
    // This ensures no stale highlights remain
    const nodeIds = Array.from(originalColors.keys());
    for (const prevId of nodeIds) {
        if (prevId !== numericNodeId) {
            const prevNode = graph.getNodeById(prevId);
            if (prevNode) {
                restoreNode(prevNode);
            }
        }
    }

    // Highlight new node
    const node = graph.getNodeById(numericNodeId);
    if (node) {
        highlightNode(node);
        currentHighlightedNodeId = numericNodeId;
    }
}

/**
 * Handles when a node has completed execution
 * @param {string|number} nodeId - The ID of the node that finished
 */
function handleNodeExecuted(nodeId) {
    if (nodeId === null || nodeId === undefined) return;

    const numericNodeId = typeof nodeId === 'string' ? parseInt(nodeId, 10) : nodeId;

    // Only restore if this is the currently highlighted node
    // The next executing event will highlight the new node
    // But if execution is done (isExecuting = false), restore immediately
    if (!isExecuting && numericNodeId === currentHighlightedNodeId) {
        restoreNodeById(numericNodeId);
    }
}

// Register the extension
app.registerExtension({
    name: EXTENSION_NAME,

    async setup() {
        // Listen for executing events - fires when a node STARTS executing
        api.addEventListener("executing", ({ detail }) => {
            const nodeId = detail?.node ?? detail;
            handleExecuting(nodeId);
        });

        // Listen for executed events - fires when a node FINISHES executing
        api.addEventListener("executed", ({ detail }) => {
            const nodeId = detail?.node;
            if (nodeId !== undefined && nodeId !== null) {
                handleNodeExecuted(nodeId);
            }
        });

        // Listen for cached execution - node was skipped due to cache
        api.addEventListener("execution_cached", ({ detail }) => {
            // Cached nodes don't need highlighting, but ensure they're not stuck highlighted
            const nodes = detail?.nodes;
            if (Array.isArray(nodes)) {
                for (const nodeId of nodes) {
                    restoreNodeById(nodeId);
                }
            }
        });

        // Listen for execution start to ensure clean state
        api.addEventListener("execution_start", () => {
            isExecuting = true;
            // Clean up any leftover highlights from previous run
            restoreAllNodes();
        });

        // Listen for execution complete
        api.addEventListener("execution_complete", () => {
            isExecuting = false;
            restoreAllNodes();
        });

        // Listen for execution error to restore colors
        api.addEventListener("execution_error", () => {
            isExecuting = false;
            restoreAllNodes();
        });

        // Listen for execution interrupted
        api.addEventListener("execution_interrupted", () => {
            isExecuting = false;
            restoreAllNodes();
        });

        console.log(`[${EXTENSION_NAME}] Extension loaded successfully`);
    }
});
