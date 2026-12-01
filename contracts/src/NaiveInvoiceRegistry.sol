// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title NaiveInvoiceRegistry — WEAK CONTROL, deliberately insecure (change order 8.2.4)
/// @notice Shows what HARBR prevents. No fingerprint check, no ML-DSA signatures, trusts msg.sender: the same
///         invoice can be registered again under a new id and financed twice by two financiers. Never use it for
///         anything but the side-by-side comparison in the demo.
contract NaiveInvoiceRegistry {
    string public constant LABEL = "WEAK CONTROL: no duplicate check, trusts msg.sender";

    struct Invoice {
        address submitter;
        string invoiceNumber;
        uint256 amount;
        address financier;
    }

    uint256 public invoiceCount;
    mapping(uint256 => Invoice) public invoices;

    event InvoiceRegistered(uint256 indexed id, address indexed submitter, string invoiceNumber, uint256 amount);
    event InvoiceFinanced(uint256 indexed id, address indexed financier, string invoiceNumber, uint256 amount);

    error AlreadyFinanced(uint256 id);
    error UnknownInvoice(uint256 id);

    function register(string calldata invoiceNumber, uint256 amount) external returns (uint256 id) {
        id = ++invoiceCount;
        invoices[id] = Invoice(msg.sender, invoiceNumber, amount, address(0));
        emit InvoiceRegistered(id, msg.sender, invoiceNumber, amount);
    }

    function finance(uint256 id) external {
        Invoice storage inv = invoices[id];
        if (inv.submitter == address(0)) revert UnknownInvoice(id);
        if (inv.financier != address(0)) revert AlreadyFinanced(id);
        inv.financier = msg.sender;
        emit InvoiceFinanced(id, msg.sender, inv.invoiceNumber, inv.amount);
    }
}
