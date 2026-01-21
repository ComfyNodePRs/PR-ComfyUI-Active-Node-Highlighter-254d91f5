/**
 * ComfyUI Active Node Highlighter
 * 
 * Highlights the currently executing node by inverting its colors.
 * Compatible with both legacy LiteGraph frontend and new Vue frontend.
 * 
 * @author kadevin
 * @license MIT
 */

import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

const EXTENSION_NAME = "ActiveNodeHighlighter";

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
    
    // Mark as dirty to trigger redraw
    if (node.setDirtyCanvas) {
        node.setDirtyCanvas(true, true);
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
        
        // Mark as dirty to trigger redraw
        if (node.setDirtyCanvas) {
            node.setDirtyCanvas(true, true);
        }
    }
}

/**
 * Restores all nodes to their original colors
 */
function restoreAllNodes() {
    const graph = app.graph;
    if (!graph) return;
    
    for (const [nodeId] of originalColors) {
        const node = graph.getNodeById(nodeId);
        if (node) {
            restoreNode(node);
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
    
    // If nodeId is null, execution has finished
    if (nodeId === null || nodeId === undefined) {
        restoreAllNodes();
        return;
    }
    
    // Convert to number if string
    const numericNodeId = typeof nodeId === 'string' ? parseInt(nodeId, 10) : nodeId;
    
    // Skip if already highlighting this node
    if (currentHighlightedNodeId === numericNodeId) {
        return;
    }
    
    // Restore previous node if any
    if (currentHighlightedNodeId !== null) {
        const prevNode = graph.getNodeById(currentHighlightedNodeId);
        if (prevNode) {
            restoreNode(prevNode);
        }
    }
    
    // Highlight new node
    const node = graph.getNodeById(numericNodeId);
    if (node) {
        highlightNode(node);
        currentHighlightedNodeId = numericNodeId;
    }
    
    // Trigger canvas redraw using requestAnimationFrame for performance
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
            const nodeId = detail?.node ?? detail;
            handleExecuting(nodeId);
        });
        
        // Listen for execution start to ensure clean state
        api.addEventListener("execution_start", () => {
            // Clean up any leftover highlights from previous run
            restoreAllNodes();
        });
        
        // Listen for execution error to restore colors
        api.addEventListener("execution_error", () => {
            restoreAllNodes();
        });
        
        // Listen for execution interrupted
        api.addEventListener("execution_interrupted", () => {
            restoreAllNodes();
        });
        
        console.log(`[${EXTENSION_NAME}] Extension loaded successfully`);
    }
});
